# Phase 7: Backend Security

---

## 1. Security Architecture Overview

```mermaid
graph TB
    subgraph External ["External"]
        CLIENT["Browser / Mobile"]
        TWILIO_WH["Twilio Webhooks"]
    end

    subgraph Security ["Security Layer"]
        NGINX["Nginx<br/>Rate Limiting<br/>SSL Termination<br/>CORS"]
        
        subgraph NestJS ["NestJS Security"]
            JWT["JWT Guard<br/>(Supabase Validation)"]
            RBAC["RBAC Guard<br/>(@Roles Decorator)"]
            TENANT["Tenant Guard<br/>(Isolation)"]
            VALIDATION["Input Validation<br/>(class-validator)"]
            AUDIT["Audit Interceptor<br/>(Log Everything)"]
            RATE["App Rate Limiter<br/>(@Throttle)"]
            HELMET["Helmet<br/>(Security Headers)"]
        end
    end

    subgraph Data ["Data Security"]
        RLS["Prisma Tenant Middleware"]
        ENCRYPT["Encryption at Rest"]
        SECRETS["Secret Management"]
    end

    CLIENT --> NGINX
    TWILIO_WH --> NGINX
    NGINX --> JWT
    JWT --> RBAC
    RBAC --> TENANT
    TENANT --> VALIDATION
    VALIDATION --> AUDIT
    AUDIT --> RLS
```

---

## 2. JWT Authentication (Supabase)

### Auth Flow

```mermaid
sequenceDiagram
    participant Client as Browser
    participant Supabase as Supabase Auth
    participant API as NestJS API
    participant DB as PostgreSQL

    Client->>Supabase: Login (email/password or OAuth)
    Supabase-->>Client: JWT (access_token + refresh_token)
    
    Client->>API: Request + Authorization: Bearer {jwt}
    API->>API: Validate JWT signature (Supabase public key)
    API->>API: Extract claims (userId, email, tenantId, role)
    API->>API: Set RequestContext
    API->>DB: Query with tenant filter
    DB-->>API: Tenant-scoped data
    API-->>Client: Response
```

### JWT Claims Structure

```json
{
  "sub": "user-uuid",
  "email": "user@company.com",
  "role": "ADMIN",
  "tenant_id": "tenant-uuid",
  "tenant_slug": "acme-corp",
  "iat": 1718700000,
  "exp": 1718703600,
  "iss": "supabase"
}
```

### Supabase Strategy Implementation

```typescript
// apps/api/src/modules/auth/strategies/supabase.strategy.ts

@Injectable()
export class SupabaseStrategy extends PassportStrategy(Strategy, 'supabase-jwt') {
  constructor(private readonly configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: configService.get('SUPABASE_JWT_SECRET'),
      issuer: `https://${configService.get('SUPABASE_PROJECT_REF')}.supabase.co/auth/v1`,
    });
  }

  async validate(payload: SupabaseJWTPayload): Promise<AuthUser> {
    if (!payload.sub) {
      throw new UnauthorizedException('Invalid token: missing subject');
    }

    // Extract custom claims set during Supabase auth hook
    const { sub, email, role, tenant_id, tenant_slug } = payload;

    if (!tenant_id) {
      throw new UnauthorizedException('Invalid token: missing tenant');
    }

    return {
      id: sub,
      email,
      role: role || 'VIEWER',
      tenantId: tenant_id,
      tenantSlug: tenant_slug,
    };
  }
}
```

### JWT Auth Guard

```typescript
// apps/api/src/common/guards/jwt-auth.guard.ts

@Injectable()
export class JwtAuthGuard extends AuthGuard('supabase-jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    // Check if route is marked as public
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    return super.canActivate(context);
  }

  handleRequest(err: any, user: any, info: any) {
    if (err || !user) {
      throw new UnauthorizedException('Authentication required');
    }
    return user;
  }
}
```

---

## 3. Role-Based Access Control (RBAC)

### Role Hierarchy

```mermaid
graph TB
    SUPER["SUPER_ADMIN<br/>(Platform Owner)"]
    ADMIN["ADMIN<br/>(Tenant Owner)"]
    MANAGER["MANAGER<br/>(Team Manager)"]
    AGENT["AGENT<br/>(Call Agent)"]
    VIEWER["VIEWER<br/>(Read Only)"]

    SUPER --> ADMIN
    ADMIN --> MANAGER
    MANAGER --> AGENT
    AGENT --> VIEWER
```

### Permission Matrix

| Resource | SUPER_ADMIN | ADMIN | MANAGER | AGENT | VIEWER |
|----------|:-----------:|:-----:|:-------:|:-----:|:------:|
| Tenants | CRUD | R(own) | R | R | R |
| Users | CRUD(all) | CRUD(own) | R | R(self) | R(self) |
| Agents (AI) | CRUD | CRUD | CRUD | R | R |
| Workflows | CRUD | CRUD | CRUD | R | R |
| Knowledge | CRUD | CRUD | CRUD | R | R |
| Calls | CRUD | CRUD | RU | R(assigned) | R |
| Leads | CRUD | CRUD | CRUD | RU | R |
| Analytics | R(all) | R(own) | R | R(own) | R |
| Audit Logs | R(all) | R(own) | R | - | - |
| Settings | CRUD | CRUD | R | - | - |

### RBAC Decorator & Guard

```typescript
// apps/api/src/common/decorators/roles.decorator.ts

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

// Usage:
@Controller('agents')
export class AgentController {
  @Post()
  @Roles('ADMIN', 'MANAGER')
  create(@Body() dto: CreateAgentDto) { ... }

  @Get()
  @Roles('ADMIN', 'MANAGER', 'AGENT', 'VIEWER')
  findAll() { ... }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@Param('id') id: string) { ... }
}

// apps/api/src/common/guards/roles.guard.ts

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles) return true;

    const request = context.switchToHttp().getRequest();
    const user: AuthUser = request.user;

    if (!user) return false;

    // SUPER_ADMIN can access everything
    if (user.role === 'SUPER_ADMIN') return true;

    return requiredRoles.includes(user.role);
  }
}
```

---

## 4. Tenant Isolation

### Prisma Middleware (Automatic Tenant Filtering)

```typescript
// apps/api/src/infrastructure/database/prisma.middleware.ts

/**
 * Prisma middleware that automatically injects tenantId
 * into all queries for tenant-scoped models.
 * 
 * This ensures NO data can leak between tenants,
 * even if a developer forgets to add the filter.
 */

const TENANT_SCOPED_MODELS = [
  'Agent', 'Workflow', 'CallSession', 'Lead', 'Contact',
  'Document', 'Note', 'CallLog', 'ScheduledCall', 'User',
  'AuditLog', 'WebhookConfig', 'PhoneNumber',
];

export function tenantIsolationMiddleware(tenantId: string) {
  return async (params: Prisma.MiddlewareParams, next: any) => {
    if (!TENANT_SCOPED_MODELS.includes(params.model)) {
      return next(params);
    }

    // Inject tenantId into WHERE clause
    switch (params.action) {
      case 'findUnique':
      case 'findFirst':
        params.args.where = { ...params.args.where, tenantId };
        break;

      case 'findMany':
      case 'count':
        params.args.where = { ...params.args.where, tenantId };
        break;

      case 'create':
        params.args.data = { ...params.args.data, tenantId };
        break;

      case 'createMany':
        if (Array.isArray(params.args.data)) {
          params.args.data = params.args.data.map(d => ({ ...d, tenantId }));
        } else {
          params.args.data = { ...params.args.data, tenantId };
        }
        break;

      case 'update':
      case 'delete':
        params.args.where = { ...params.args.where, tenantId };
        break;

      case 'updateMany':
      case 'deleteMany':
        params.args.where = { ...params.args.where, tenantId };
        break;
    }

    return next(params);
  };
}

// Usage in PrismaService:
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
  }

  /**
   * Get a tenant-scoped Prisma client
   */
  forTenant(tenantId: string): PrismaClient {
    const client = new PrismaClient();
    client.$use(tenantIsolationMiddleware(tenantId));
    return client;
  }
}
```

### Tenant Context Middleware

```typescript
// apps/api/src/modules/tenant/middleware/tenant-context.middleware.ts

@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    // Extract tenantId from JWT (set by auth guard)
    const user = req.user as AuthUser;
    
    if (user?.tenantId) {
      // Attach tenant context to request for use in services
      req['tenantContext'] = {
        tenantId: user.tenantId,
        tenantSlug: user.tenantSlug,
      };
    }
    
    next();
  }
}

// Custom decorator to extract tenant context
export const CurrentTenant = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.tenantContext;
  },
);
```

---

## 5. Audit Logging

```typescript
// apps/api/src/common/interceptors/audit.interceptor.ts

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const handler = context.getHandler();
    
    // Only audit write operations
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      return next.handle();
    }

    const auditContext = {
      userId: request.user?.id,
      tenantId: request.user?.tenantId,
      action: `${request.method} ${request.route.path}`,
      resource: context.getClass().name.replace('Controller', ''),
      resourceId: request.params?.id,
      ip: request.ip,
      userAgent: request.headers['user-agent'],
      requestBody: this.sanitizeBody(request.body),
      timestamp: new Date(),
    };

    return next.handle().pipe(
      tap({
        next: (response) => {
          // Log successful action
          this.auditService.log({
            ...auditContext,
            status: 'success',
            responseStatus: 200,
          }).catch(() => {}); // Don't block on audit failures
        },
        error: (error) => {
          // Log failed action
          this.auditService.log({
            ...auditContext,
            status: 'failure',
            responseStatus: error.status || 500,
            errorMessage: error.message,
          }).catch(() => {});
        },
      }),
    );
  }

  /**
   * Remove sensitive fields from request body before logging
   */
  private sanitizeBody(body: any): any {
    if (!body) return null;
    
    const sensitiveFields = ['password', 'token', 'secret', 'apiKey', 'creditCard'];
    const sanitized = { ...body };
    
    for (const field of sensitiveFields) {
      if (sanitized[field]) {
        sanitized[field] = '[REDACTED]';
      }
    }
    
    return sanitized;
  }
}

// Audit Service
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditLogEntry): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        id: generateUUID(),
        tenantId: entry.tenantId,
        userId: entry.userId,
        action: entry.action,
        resource: entry.resource,
        resourceId: entry.resourceId,
        status: entry.status,
        ip: entry.ip,
        userAgent: entry.userAgent,
        requestBody: entry.requestBody,
        errorMessage: entry.errorMessage,
        createdAt: entry.timestamp,
      },
    });
  }

  async query(params: QueryAuditParams): Promise<PaginatedResult<AuditLog>> {
    const where: any = { tenantId: params.tenantId };
    
    if (params.userId) where.userId = params.userId;
    if (params.resource) where.resource = params.resource;
    if (params.action) where.action = { contains: params.action };
    if (params.startDate) where.createdAt = { gte: params.startDate };
    if (params.endDate) where.createdAt = { ...where.createdAt, lte: params.endDate };

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: params.skip || 0,
        take: params.take || 50,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { data, total, skip: params.skip, take: params.take };
  }
}
```

---

## 6. API Security

### Rate Limiting

```typescript
// Nginx layer (primary)
// nginx/nginx.conf
// limit_req_zone $binary_remote_addr zone=api:10m rate=100r/m;
// limit_req zone=api burst=20 nodelay;

// Application layer (secondary, per-tenant)
@Controller('calls')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CallController {
  @Post('initiate')
  @Throttle({ default: { limit: 10, ttl: 60000 } }) // 10 calls per minute
  @Roles('ADMIN', 'MANAGER')
  async initiateCall(@Body() dto: CreateCallDto) { ... }

  @Get()
  @Throttle({ default: { limit: 100, ttl: 60000 } }) // 100 reads per minute
  async listCalls() { ... }
}
```

### Input Validation

```typescript
// apps/api/src/modules/agent/dto/create-agent.dto.ts

export class CreateAgentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(/^[a-zA-Z0-9\s\-_]+$/, { message: 'Name contains invalid characters' })
  name: string;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  description?: string;

  @IsUUID()
  workflowId: string;

  @IsObject()
  @ValidateNested()
  @Type(() => VoiceConfigDto)
  voiceConfig: VoiceConfigDto;

  @IsEnum(['active', 'inactive', 'draft'])
  status: string;
}

// Global validation pipe
app.useGlobalPipes(new ValidationPipe({
  whitelist: true,         // Strip unknown properties
  forbidNonWhitelisted: true, // Throw on unknown properties
  transform: true,         // Auto-transform types
  transformOptions: {
    enableImplicitConversion: false, // Explicit types only
  },
}));
```

### Security Headers (Helmet)

```typescript
// apps/api/src/main.ts

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "wss:", "https:"],
    },
  },
  crossOriginEmbedderPolicy: true,
  crossOriginOpenerPolicy: true,
  crossOriginResourcePolicy: { policy: 'same-site' },
  dnsPrefetchControl: true,
  frameguard: { action: 'deny' },
  hidePoweredBy: true,
  hsts: { maxAge: 31536000, includeSubDomains: true },
  ieNoOpen: true,
  noSniff: true,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
}));
```

---

## 7. Secret Management

### Environment Variables Structure

```bash
# .env.example

# ═══ Application ═══
NODE_ENV=production
PORT=4000
API_BASE_URL=https://api.kantaswara.com

# ═══ Database ═══
DATABASE_URL=postgresql://user:pass@postgres:5432/kantaswara

# ═══ Redis ═══
REDIS_URL=redis://redis:6379

# ═══ Supabase ═══
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
SUPABASE_JWT_SECRET=your-jwt-secret

# ═══ Voice Providers ═══
DEEPGRAM_API_KEY=dg-xxx
CARTESIA_API_KEY=cart-xxx
GEMINI_API_KEY=gem-xxx

# ═══ Telephony ═══
TWILIO_ACCOUNT_SID=ACxxx
TWILIO_AUTH_TOKEN=xxx
TWILIO_PHONE_NUMBER=+1234567890

# ═══ LiveKit ═══
LIVEKIT_API_URL=https://livekit.kantaswara.com
LIVEKIT_API_KEY=xxx
LIVEKIT_API_SECRET=xxx
LIVEKIT_WS_URL=wss://livekit.kantaswara.com

# ═══ ChromaDB ═══
CHROMADB_URL=http://chromadb:8000

# ═══ Encryption ═══
ENCRYPTION_KEY=32-byte-hex-key-for-aes-256
```

### Secret Handling Rules

| Rule | Implementation |
|------|---------------|
| Never commit secrets | `.env` in `.gitignore`, use `.env.example` as template |
| Rotate keys regularly | Document rotation procedure per secret |
| Encrypt at rest | Database connection uses SSL, Redis uses TLS in production |
| Minimize exposure | Services only receive secrets they need (Docker env scoping) |
| Audit access | Log when secrets are accessed programmatically |

### Docker Secret Scoping

```yaml
# docker-compose.yml (secrets section)
services:
  backend:
    environment:
      - DATABASE_URL
      - REDIS_URL
      - SUPABASE_JWT_SECRET
      - DEEPGRAM_API_KEY
      - CARTESIA_API_KEY
      - GEMINI_API_KEY
      - TWILIO_ACCOUNT_SID
      - TWILIO_AUTH_TOKEN

  frontend:
    environment:
      # Frontend only gets public keys
      - NEXT_PUBLIC_SUPABASE_URL
      - NEXT_PUBLIC_SUPABASE_ANON_KEY
      - NEXT_PUBLIC_API_URL
    # No access to: DEEPGRAM_API_KEY, TWILIO_AUTH_TOKEN, etc.
```

---

## 8. Webhook Security (Twilio)

```typescript
// Twilio webhook signature validation
@Controller('telephony/twilio')
export class TwilioWebhookController {
  @Post('incoming')
  @Public() // No JWT required — Twilio signature instead
  async handleIncoming(@Req() req: Request, @Res() res: Response) {
    // Validate Twilio request signature
    const isValid = twilio.validateRequest(
      this.configService.get('TWILIO_AUTH_TOKEN'),
      req.headers['x-twilio-signature'] as string,
      `${this.configService.get('API_BASE_URL')}/api/telephony/twilio/incoming`,
      req.body,
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid Twilio signature');
    }

    // Process the webhook...
  }
}
```

---

## 9. Security Checklist

| Category | Item | Status |
|----------|------|--------|
| **Authentication** | JWT validation (Supabase) | ✅ Designed |
| **Authentication** | Token expiry (1 hour) | ✅ Designed |
| **Authentication** | Refresh token rotation | ✅ Supabase built-in |
| **Authorization** | Role-based access control | ✅ Designed |
| **Authorization** | Resource-level permissions | ✅ Designed |
| **Tenant Isolation** | Prisma middleware (auto WHERE) | ✅ Designed |
| **Tenant Isolation** | ChromaDB namespacing | ✅ Designed |
| **Tenant Isolation** | Redis key prefixing | ✅ Designed |
| **Input Validation** | DTO validation (class-validator) | ✅ Designed |
| **Input Validation** | Whitelist unknown properties | ✅ Designed |
| **Rate Limiting** | Nginx layer | ✅ Designed |
| **Rate Limiting** | App layer (@Throttle) | ✅ Designed |
| **Audit** | Write operation logging | ✅ Designed |
| **Audit** | Sensitive field redaction | ✅ Designed |
| **API Security** | CORS configuration | ✅ Designed |
| **API Security** | Helmet security headers | ✅ Designed |
| **API Security** | HTTPS enforcement | ✅ Nginx |
| **Secrets** | Environment variable management | ✅ Designed |
| **Secrets** | Docker secret scoping | ✅ Designed |
| **Webhook** | Twilio signature validation | ✅ Designed |

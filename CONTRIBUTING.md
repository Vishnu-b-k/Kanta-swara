# Contributing to KantaSwara

First off, thank you for considering contributing to KantaSwara!

## 🛠️ Development Workflow

1. **Branching Strategy**
   - We use a trunk-based development workflow.
   - Create a new branch for your feature or bugfix from `mani` (or the primary working branch).
   - Branch naming convention: `feature/your-feature-name` or `bugfix/issue-description`.

2. **Commit Messages**
   - Write clear, concise commit messages.
   - Use imperative mood: "Fix login redirect loop" instead of "Fixed login redirect loop".
   - If your commit addresses an issue, include the issue number.

3. **Code Quality & Style**
   - This project uses **ESLint** and **Prettier** for code formatting.
   - Always run `npm run lint` and `npm run build` before submitting a PR.
   - Ensure there are no TypeScript compiler errors.
   - Follow the established Feature-First architecture (see `ARCHITECTURE.md`).

4. **Pull Requests**
   - Push your branch to the remote repository.
   - Open a Pull Request (PR) against the main working branch.
   - Provide a clear summary of what your PR accomplishes and how to test it.

## 🐛 Reporting Bugs

If you find a bug, please create an issue in the issue tracker with the following information:
1. Steps to reproduce the behavior.
2. What you expected to happen.
3. What actually happened.
4. Environment details (OS, Browser, Node version).

## ✨ Suggesting Enhancements

If you have an idea for a new feature, please open a discussion or issue before writing code to ensure it aligns with the project roadmap.

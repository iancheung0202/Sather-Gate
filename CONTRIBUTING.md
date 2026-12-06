# Contributing to Sather Gate

If you are a member of the server and want to help, you are welcome to. Since you can't run your own copy, the process is a little different from most projects.

1. **Open an issue first.** For anything larger than a small fix, wait until we have agreed on it before writing code. I don't merge large pull requests that arrive without a discussion.
2. **Fork the repo and make the change in your fork.** Keep it small and about one thing.
3. **Check it builds.** In `web/`, run `npm install`, then `npx tsc --noEmit` and `npm run build`. For Python, run `python -m py_compile *.py`.
4. **Open a pull request against `main`** and I will review, test, merge and deploy it.

## What I look for:

- **Nothing cut.** You can tidy up how something is written, but leave what it does alone unless that is the point of the change.
- **No weaker security.** 
- **No student data anywhere it does not need to be.** 
- **Screens follow design principles in [`docs/design.md`](docs/design.md).** 
- **Small, plain code.** Short functions with a one-line docstring, no dead code, and comments only for what the code can't say itself.
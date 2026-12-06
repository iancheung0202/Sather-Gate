# Sather Gate

Sather Gate is the staff dashboard and helper bot behind the UC Berkeley Discord server. Students ask to be verified through a Google Form, staff check each submission against student records on the dashboard, and the bot gives the roles, welcomes the student and looks after a few other jobs in the server.

This project is **private and not intended for public or self-use**. It is open-sourced solely for **transparency, education, and portfolio display purposes**. The codebase is tightly coupled to UC Berkeley's Discord server infrastructure, Google Cloud configuration, and internal workflows. Running your own instance would require significant adaptation and is not supported.

> If you discover a security vulnerability, please do not open a public issue for a security problem. Email **iancheung@berkeley.edu** and I will answer as soon as I can.

## Tech

- Python 3.10 with [FastAPI](https://fastapi.tiangolo.com) and [discord.py](https://discordpy.readthedocs.io) 2.6, in one process
- React 19, TypeScript, Vite, Tailwind CSS 4, react-aria-components and TanStack Query for the dashboard
- Google Sign-In for login, and the Google Sheets and Drive APIs for submissions and student records
- SQLite for student records, settings, templates and events
- Docker Compose in production, deployed by GitHub Actions

## Deployment

Every push to `main` is deployed by the `deploy` job via Github Workflows. It connects to the server over SSH, pulls `main` and runs `scripts/deploy.sh`, which rebuilds and restarts the container.

## License 

All rights reserved. The code is public so people can read it and send pull requests, but please don't run, copy or reuse it without asking me first. The details are in [LICENSE](LICENSE).

Built and maintained by [Ian Cheung](https://iancheung.dev) for the UC Berkeley Discord server. This project is run by students and is not an official service of the University of California, Berkeley.

*Copyright (c) 2026 Ian Cheung.*

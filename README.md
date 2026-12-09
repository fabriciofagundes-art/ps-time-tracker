# PS Time Tracker

A free, open-source, local-first time tracking plugin for Adobe Photoshop, designed for professional artists, students, hobbyists and collaborative creative workflows.

**Status: pre-alpha / planning. No installable plugin is available yet.**

## Planned features

- Track time per document, customizable workflow stage and artist.
- Resume existing work or create a stage automatically when opening a document, with an opt-out.
- Store portable work history in document XMP metadata, backed by a local recovery cache.
- Optional inactivity detection and configurable tracking modes for research outside Photoshop or focused document work.
- Optional hourly rates in BRL or USD.
- Global stage breakdown (donut chart), individual and comparative artist reports (bar charts), and export.
- Manual corrections, reusable stage presets and privacy-aware sharing.

No mandatory account, subscription, telemetry or external server is planned.

## Development

After local development readiness (v0.0.1), the first technical milestone is a Photoshop UXP proof of concept for metadata persistence, lifecycle events and privacy-safe handling. JavaScript is the planned implementation language. Compatibility and installation details will be published after real-world testing.

- [Functional specification](docs/SPECIFICATION.md)
- [Technical architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Português brasileiro](docs/pt-BR/SPECIFICACAO.md)
- [Privacy design](PRIVACY.md)
- [Contributing](CONTRIBUTING.md)
- [Local development and tests](docs/LOCAL_TESTING.md)
- [Agent handoff](docs/HANDOFF.md)
- [Changelog](CHANGELOG.md)

## License

GNU General Public License v3. See [LICENSE](LICENSE).

Independent project; not affiliated with or endorsed by Adobe.

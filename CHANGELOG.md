# Changelog

All notable changes to metrics are listed here, newest first. Versions follow [Semantic Versioning](https://semver.org). While metrics is on 0.x, a minor version may include breaking changes.

## 0.7.1

### Fixed

- Load chart sections with many metrics ([8e8a062](https://github.com/chiwanpark/metrics/commit/8e8a0626bf4f89ff863c7757aeda455815dee7f8))

## 0.7.0

### Added

- Replace the default Svelte favicon with a loss curve icon ([8c8af91](https://github.com/chiwanpark/metrics/commit/8c8af911b814c5ad9ca4425213a404c34f45468a))

## 0.6.1

### Fixed

- Show the log lines of each segment of a resumed run in order ([e9bb6fe](https://github.com/chiwanpark/metrics/commit/e9bb6feddb1a62312a59a5d444de5e4a816da408))

## 0.6.0

### Added

- Download and copy the logs of a run ([b4a5f4a](https://github.com/chiwanpark/metrics/commit/b4a5f4a08446263285308d75ea13620cf708b8a2))
- Limit Ctrl+A to the log lines after a click in the log panel ([36d6b32](https://github.com/chiwanpark/metrics/commit/36d6b327c7f3e0836e39a4d4af5df5491c93a0a4))
- Edit the tags and summary of a run, and delete several of its artifacts ([8e9b252](https://github.com/chiwanpark/metrics/commit/8e9b252d7f901c7042f92fe22e734f28690a83dc))

## 0.5.0

### Added

- Plot charts against the wall clock time since the run start ([6ef7af8](https://github.com/chiwanpark/metrics/commit/6ef7af83a9e0b689eed5765c389263a0d5ec4534))
- Add a button that resets the zoom of the charts ([edb9714](https://github.com/chiwanpark/metrics/commit/edb9714718b86e47f7d293c507ec218c85f5b7ea))

### Performance

- Load the charts of a section only when it is open ([ed779c9](https://github.com/chiwanpark/metrics/commit/ed779c9f5baa0fabfd2108f6fddb5da9cf4ce43f))

## 0.4.1

### Performance

- Reduce the D1 rows read by charts, lists, and artifact files ([a8f7b0b](https://github.com/chiwanpark/metrics/commit/a8f7b0b89fffe10198fe431d5f499b45ef7c79ad))

## 0.4.0

### Added

- Compare the charts of runs ([d111734](https://github.com/chiwanpark/metrics/commit/d1117346a5197769648a8e4ff43cc80ce9dfb44a))
- **Breaking:** Store artifacts in Azure Blob Storage ([ac059d8](https://github.com/chiwanpark/metrics/commit/ac059d84948403d5aa2cde8b17d5cb7cf0cdeb81))

### Performance

- Reduce the D1 rows read by the chart queries ([f87ebd6](https://github.com/chiwanpark/metrics/commit/f87ebd623a00f00549429b75a530f96842335095))

## 0.3.0

### Added

- Delete multiple items at once in the viewer ([afb1be0](https://github.com/chiwanpark/metrics/commit/afb1be0c306e8850a28ae25865d903da14d03063))

## 0.2.1

### Fixed

- Send a Content-Type with artifact uploads ([3b3d197](https://github.com/chiwanpark/metrics/commit/3b3d197031b580eee0fbe6b0f1cfef5477128005))

## 0.2.0

### Added

- Store W&B artifacts in Cloudflare R2 ([ca96d52](https://github.com/chiwanpark/metrics/commit/ca96d524d9c092a4f9d90ba585fc6d70c86af1e1))

### Fixed

- Accept GraphQL requests with an empty operation name ([ca1b5b2](https://github.com/chiwanpark/metrics/commit/ca1b5b292db6a11103df71c0e095b36a40ff9b0d))

## 0.1.0

### Added

- Initialize W&B-compatible metrics server on Cloudflare Workers ([8b3d007](https://github.com/chiwanpark/metrics/commit/8b3d007538c35c2e3e3d28574ba3badfbc3c3b4f))
- Record run config and metrics through a W&B-compatible API ([ea3bd4b](https://github.com/chiwanpark/metrics/commit/ea3bd4bb7d3c523b83743a0c496c343aee82262b))
- Add a web viewer for runs with charts and dummy data ([8c2702f](https://github.com/chiwanpark/metrics/commit/8c2702f45b398bac7ba06aa064dc38d5ae0efc45))
- Add an x-axis toggle for step and wall time to the charts ([0df11fd](https://github.com/chiwanpark/metrics/commit/0df11fd398744bee37417239a95b1380a8041d93))
- Store console logs and show them in the viewer ([ac9ad99](https://github.com/chiwanpark/metrics/commit/ac9ad994e33dde36170db1b4dc4b979acbc4fe0f))
- Delete runs, projects, users, and API keys ([c3d817a](https://github.com/chiwanpark/metrics/commit/c3d817a6e278253a710998f6b461f7266c4f99c9))
- Manage API keys in the viewer and remove users ([0e4ecbf](https://github.com/chiwanpark/metrics/commit/0e4ecbf6a7734871a4351c6222c57bd0ec63b91d))
- Require Cloudflare Access for the viewer ([960147d](https://github.com/chiwanpark/metrics/commit/960147d112ceeaa4bb0a160bd431ea379561d45c))
- Serve the Worker on the custom domain metrics.chiwanpark.com ([d1c1468](https://github.com/chiwanpark/metrics/commit/d1c1468f43e974e1a8605331788adc0978e084f4))

## [0.3.7](https://github.com/prostojs/wf/compare/v0.3.6...v0.3.7) (2026-12-24)


### Bug Fixes

* **outlets:** the length of an encapsulated token shows the size of its state only in 256-byte steps ([53f3209](https://github.com/prostojs/wf/commit/53f3209a50aeffa83913bc3473a58d152ca5b0a9))



## [0.3.6](https://github.com/prostojs/wf/compare/v0.3.5...v0.3.6) (2026-12-22)


### Features

* a while loop that never pauses fails after maxRounds rounds (default 10 000) ([b4407dd](https://github.com/prostojs/wf/commit/b4407ddcc271d534229876b0774b6a5b5488313a))



## [0.3.5](https://github.com/prostojs/wf/compare/v0.3.4...v0.3.5) (2026-12-21)


### Bug Fixes

* resume re-asks a condition that failed to evaluate, keeps the paused iteration and delivers the input once ([f5f2851](https://github.com/prostojs/wf/commit/f5f2851bbeb18c533aa5ddc4fe86a741e8ffcaaf))



## [0.3.4](https://github.com/prostojs/wf/compare/v0.3.3...v0.3.4) (2026-12-07)



## [0.3.3](https://github.com/prostojs/wf/compare/v0.3.2...v0.3.3) (2026-12-07)


### Bug Fixes

* **outlets:** a minted token keeps its expiry across re-pauses under the same handle ([35ee484](https://github.com/prostojs/wf/commit/35ee484ff1babaef0aadd70f5cca551b61f6a412))



## [0.3.2](https://github.com/prostojs/wf/compare/v0.3.1...v0.3.2) (2026-12-06)


### Features

* **outlets:** HandleStateStrategy.storeKeysFor(token) returns the store keys behind a token ([7b8b723](https://github.com/prostojs/wf/commit/7b8b723613d54fbaef8282ca0b36f237b0f4f6f3))



## [0.3.1](https://github.com/prostojs/wf/compare/v0.3.0...v0.3.1) (2026-11-07)


### Features

* **outlets:** optional WfStateStrategy.expiresAtFor(options?, now?) and public defaultTtl on built-in strategies ([c34aaa1](https://github.com/prostojs/wf/commit/c34aaa1e587c991b0d64b5a8c84c933cd864c9d4))



# [0.3.0](https://github.com/prostojs/wf/compare/v0.2.1...v0.3.0) (2026-10-21)


### Features

* **outlets:** atomic memory store, hashHandles, exact-expiry persistEntry/consumeEntry, headless mint, store contract checker ([e32fd37](https://github.com/prostojs/wf/commit/e32fd375b16b42fff44f69eddbbf1823090927e9))



## [0.2.1](https://github.com/prostojs/wf/compare/v0.2.0...v0.2.1) (2026-05-26)


### Features

* **state:** allow handle override on WfStateStrategy.persist for stable resumption tokens ([7d4ea6c](https://github.com/prostojs/wf/commit/7d4ea6c27d4d25dbd7d06c043e65ec1242a61814))



# [0.2.0](https://github.com/prostojs/wf/compare/v0.1.1...v0.2.0) (2026-04-21)


### Features

* **outlets:** add tokenDelivery field to WfOutlet interface ([dd4a6cf](https://github.com/prostojs/wf/commit/dd4a6cf01f820ceb482b9711347403c99f302bf7))



## [0.1.1](https://github.com/prostojs/wf/compare/v0.1.0...v0.1.1) (2026-03-23)


### Features

* add optional meta field to TFlowState for consumer metadata ([ef84357](https://github.com/prostojs/wf/commit/ef84357fc0d6affee5e90776c5445c07cfd3012d))



# [0.1.0](https://github.com/prostojs/wf/compare/v0.0.18...v0.1.0) (2026-03-23)


### Features

* add workflow outlets sub-export with state strategies, step helpers, and tests ([f514aab](https://github.com/prostojs/wf/commit/f514aabbcc4d6624a9e60ba218ce5d30909bc2b4))



## [0.0.18](https://github.com/prostojs/wf/compare/v0.0.17...v0.0.18) (2024-01-26)

## [0.0.17](https://github.com/prostojs/wf/compare/v0.0.16...v0.0.17) (2024-01-19)

### Bug Fixes

- fix prefixStepId for undefined id ([a060568](https://github.com/prostojs/wf/commit/a06056801c929dcb2063b802b782e2b4e815a4b3))

## [0.0.16](https://github.com/prostojs/wf/compare/v0.0.15...v0.0.16) (2024-01-19)

### Bug Fixes

- fix getItemStepId with prefix ([5ff23e6](https://github.com/prostojs/wf/commit/5ff23e68f7c9dab4ae8d2dd3d9e59924082dbc9c))

## [0.0.15](https://github.com/prostojs/wf/compare/v0.0.14...v0.0.15) (2024-01-19)

### Features

- add generic for inputRequired ([badece7](https://github.com/prostojs/wf/commit/badece7e575032fbff064d1df7fe4da877c88596))

## [0.0.14](https://github.com/prostojs/wf/compare/v0.0.13...v0.0.14) (2024-01-16)

### Features

- braking - move schemaId to state ([c00a3b2](https://github.com/prostojs/wf/commit/c00a3b290984912f21602e24dd6b576628b7acdd))

## [0.0.13](https://github.com/prostojs/wf/compare/v0.0.12...v0.0.13) (2024-01-16)

### Features

- add errorList and expires to wf result ([4d11c1b](https://github.com/prostojs/wf/commit/4d11c1b1b46a32b7c4e6147b7b4539b88b479c7b))

## [0.0.12](https://github.com/prostojs/wf/compare/v0.0.11...v0.0.12) (2024-01-15)

### Features

- add prefixed schemas steps ([f8b7596](https://github.com/prostojs/wf/commit/f8b7596661c788b768ec2eb396b1e0108f0105bd))

## [0.0.11](https://github.com/prostojs/wf/compare/v0.0.10...v0.0.11) (2024-01-15)

### Bug Fixes

- fix mjs build ([559f542](https://github.com/prostojs/wf/commit/559f542b970078eade1e4672c1665ff3945c2422))
- update release script ([46babba](https://github.com/prostojs/wf/commit/46babbaed8f4113ffc63dc12fc9133cb2c8956f7))

## [0.0.10](https://github.com/prostojs/wf/compare/v0.0.9...v0.0.10) (2023-10-06)

## [0.0.9](https://github.com/prostojs/wf/compare/v0.0.8...v0.0.9) (2023-10-02)

### Bug Fixes

- revert input cleanup ([dea0ceb](https://github.com/prostojs/wf/commit/dea0cebe7844644e561cd11f8799c4b2e6a24b5c))

## [0.0.8](https://github.com/prostojs/wf/compare/v0.0.7...v0.0.8) (2023-10-02)

### Bug Fixes

- clear input after passing into a loop ([77739f9](https://github.com/prostojs/wf/commit/77739f9cde031fa56306e1c451a7328e800d8ceb))

## [0.0.7](https://github.com/prostojs/wf/compare/v0.0.6...v0.0.7) (2023-09-30)

## [0.0.6](https://github.com/prostojs/wf/compare/v0.0.5...v0.0.6) (2023-08-02)

### Bug Fixes

- fix input check ([8bcc33a](https://github.com/prostojs/wf/commit/8bcc33a1588a979fc444c0a0cf29c25996daf9ed))
- fix input check in createStep ([d847aa0](https://github.com/prostojs/wf/commit/d847aa0605d84dd643350d937f7efc545da2e228))

## [0.0.5](https://github.com/prostojs/wf/compare/v0.0.4...v0.0.5) (2023-08-02)

### Features

- add spy argument to start/resume ([7ebb9f5](https://github.com/prostojs/wf/commit/7ebb9f52e1121be08f0eb278a8494dc50873da18))

## [0.0.4](https://github.com/prostojs/wf/compare/v0.0.3...v0.0.4) (2023-08-02)

### Bug Fixes

- fix test cases ([455db33](https://github.com/prostojs/wf/commit/455db33efbb9b1bcffcd7620f55d522ba5f654a4))
- fix test cases ([f908de0](https://github.com/prostojs/wf/commit/f908de04efe04d39b54ea203f781150b8e981e08))

### Features

- add spy interface for monitoring wf ([e18f2bd](https://github.com/prostojs/wf/commit/e18f2bd9a39aa47878dcf50955cba2a02d97ed4b))
- add while loops ([2ea7d34](https://github.com/prostojs/wf/commit/2ea7d34aa68a3a22734fcdd59900a8869141e402))

## [0.0.3](https://github.com/prostojs/wf/compare/v0.0.2...v0.0.3) (2023-07-28)

### Bug Fixes

- use resolveStep in validateSchema ([4382b6a](https://github.com/prostojs/wf/commit/4382b6a66f929650232ae0ff1f87e7aa1c8f34b6))

## [0.0.2](https://github.com/prostojs/wf/compare/v0.0.1...v0.0.2) (2023-07-28)

### Features

- add "addStep" to Workflow ([0c301c4](https://github.com/prostojs/wf/commit/0c301c4ee474779bb9fb15617d91003fde115a4d))

## 0.0.1 (2023-07-28)

### Features

- implement wf framework ([a8c70fc](https://github.com/prostojs/wf/commit/a8c70fcaeb13ddd052a2c9a3b489174a6a391009))

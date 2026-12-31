# Contributing

Each folder is one package with its own README, tests and version.

1. Open an issue first when you want to add an operation or an integration.
2. In the folder that you change, run `npm install`, `npm run lint` and `npm test`.
3. Test the change with Donut Browser itself. The tests use a stand-in for its local API.
4. Raise the version in `package.json`. A new version on `main` goes to npm, or for the
   browser extension to the releases.

The code is under the [MIT license](LICENSE). Before we can merge your pull request, you must agree to the
[Contributor License Agreement](CONTRIBUTOR_LICENSE_AGREEMENT.md): tick its box in the pull request
description. The agreement also lets us offer the code under other licenses. You keep all rights to use
your contribution in other places.

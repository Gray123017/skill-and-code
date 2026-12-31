# skill-and-code

Experiments in [Blood](https://github.com/anomalyco/blood), an early pre-alpha programming language.

- `.claude/skills/blood/`: the Blood 0.0.29 agent skill, copied from the official release (MIT, see its `LICENSE`)
- `ndola/`: [Ndola Drive](ndola/README.md), a 3D driving game on the real streets of Ndola, with installers for Windows, Fedora and Kali
- `hello/`: starter project

## Setup

Needs Clang 16+ on Linux, or Xcode Command Line Tools on macOS.

```sh
git clone --depth 1 https://github.com/anomalyco/blood
sh blood/tools/install/install.sh --version 0.0.29
export PATH="$HOME/.blood/bin:$PATH"

cd hello
blood test
blood run
```

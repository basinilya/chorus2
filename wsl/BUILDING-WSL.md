# Building in WSL Ubuntu 24.04

Run these commands from the repository root in an Ubuntu 24.04 WSL shell.

## Avoid unnecessary changes

Source files should not be committed with CRLF.
New files in /dist/ should not be committed (unless the maintainer prepares a release).
Existing files in /dist/ should not be committed when changed.

```
(
  G=$(git rev-parse --git-dir)
  printf '\n%s\n' '*        text=auto' >>"${G:?}/info/attributes"
  printf '\n/dist/\n' >>"${G:?}/info/exclude"
  git ls-files -z -- dist | xargs --no-run-if-empty -0 git update-index --skip-worktree
)
```

## Install build dependencies

```bash
sudo apt-get update
sudo apt-get install -y nodejs npm ruby-full ruby-dev build-essential zip ruby-sorted-set

npm ci
sudo gem install bundler -v 2.3.27
bundle _2.3.27_ install
sudo npm install --global grunt-cli
```

`ruby-sorted-set` also installs `ruby-rbtree`. The project uses legacy Eco,
Compass, Sass, and MultiJson versions, so a plain build is not compatible with
the current Node.js and Ruby versions in Ubuntu 24.04. Apply the following
temporary workarounds inside the ignored `node_modules` directory.

## Apply compatibility workarounds

Eco's old preprocessor uses `sys.inspect` to format template strings. On
current Node.js it can split a string into CoffeeScript syntax that the locked
compiler cannot parse. Replace that formatter locally:

```bash
python3 - <<'PY'
from pathlib import Path

path = Path("node_modules/eco/lib/eco/preprocessor.js")
source = path.read_text()
old = "sys.inspect(string)"
if old not in source:
    raise SystemExit(f"Expected Eco formatter not found in {path}")
path.write_text(source.replace(old, "JSON.stringify(string)", 1))
PY
```

Ruby 3.2 removed `File.exists?` and the old MultiJson version captures an
implicit block with `Proc.new`. Add a temporary compatibility shim:

```bash
cat > node_modules/build-ruby-compat.rb <<'RUBY'
class File
  def self.exists?(path)
    exist?(path)
  end unless respond_to?(:exists?)
end

require '/var/lib/gems/3.2.0/gems/multi_json-1.13.1/lib/multi_json/options_cache'

module MultiJson
  module OptionsCache
    def fetch(type, key, &block)
      cache = instance_variable_get("@#{type}_cache")
      cache.key?(key) ? cache[key] : write(cache, key, &block)
    end
  end
end
RUBY
```

## Build

Expose Ubuntu's `sorted_set` and `rbtree` gems to the legacy Compass process,
then run the project's full Grunt build:

```bash
RUBYOPT="-I/usr/share/rubygems-integration/all/gems/sorted_set-1.0.3/lib \
-I/usr/lib/x86_64-linux-gnu/rubygems-integration/3.2.0/gems/rbtree-0.4.6/lib \
-I/usr/lib/x86_64-linux-gnu/rubygems-integration/3.2.0/extensions/x86_64-linux-gnu/3.2.0/rbtree-0.4.6 \
-r$PWD/node_modules/build-ruby-compat.rb" grunt build
```

The generated bundles are written under `dist/`. The compatibility changes are
only in ignored `node_modules`; `npm ci` removes them, so reapply the workarounds
after reinstalling Node dependencies. These paths match Ubuntu 24.04's Ruby
3.2 packages and the versions in this repository's lockfiles.

## Build package

```
(
  set -euo pipefail
  set -- unversioned
  echo "removing old zip and build files"
  echo "=============================================="
  rm -f webinterface.default*.zip
  rm -f dist/js/build/*.js

  echo "Building zip"
  echo "=============================================="
  cp -r ./dist ./webinterface.default
  zip -r -q webinterface.default.$1.zip ./webinterface.default
  rm -rf ./webinterface.default

  echo "Build complete"
  echo "=============================================="
)
```

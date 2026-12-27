#!/bin/bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

echo "Applying workaround for Eco old preprocessor"
sed -b -E -i \
  -e "s/sys[.]inspect[(]string[)]/sys.inspect(string)/" \
  node_modules/eco/lib/eco/preprocessor.js

echo "Applying workaround for old MultiJson with new Ruby"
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

echo "running grunt build"
RUBYOPT="-I/usr/share/rubygems-integration/all/gems/sorted_set-1.0.3/lib \
-I/usr/lib/x86_64-linux-gnu/rubygems-integration/3.2.0/gems/rbtree-0.4.6/lib \
-I/usr/lib/x86_64-linux-gnu/rubygems-integration/3.2.0/extensions/x86_64-linux-gnu/3.2.0/rbtree-0.4.6 \
-r$PWD/node_modules/build-ruby-compat.rb" grunt build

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

const rewire = require('rewire');
const path = require('path');

// Pointing to file which we want to re-wire — this is original build script
const defaults = rewire('react-scripts/scripts/build.js');

// Getting configuration from original build script
let config = defaults.__get__('config');

// If we want to move build result into a different folder, we can do that!
// Please note: that should be an absolute path!
config.output.path = path.join(path.dirname(__dirname), 'build');

// If we want to rename resulting bundle file to not have hashes, we can do that!
config.output.filename = 'popup.js';

// And the last thing: disabling splitting
config.optimization.splitChunks = {
    cacheGroups: {
        default: false,
    },
};
config.optimization.runtimeChunk = false;

// Allow imports from ../shared/
config.resolve = config.resolve || {};
config.resolve.alias = {
    ...(config.resolve.alias || {}),
    '@shared': path.resolve(__dirname, '../../shared'),
};

// Remove ModuleScopePlugin so we can import from ../shared/
config.resolve.plugins = (config.resolve.plugins || []).filter(
    (plugin) => !plugin || plugin.constructor.name !== 'ModuleScopePlugin'
);

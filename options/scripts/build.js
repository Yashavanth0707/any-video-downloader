const rewire = require('rewire');
const path = require('path');

const defaults = rewire('react-scripts/scripts/build.js');
let config = defaults.__get__('config');

config.output.path = path.join(path.dirname(__dirname), 'build');
config.output.filename = 'options.js';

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

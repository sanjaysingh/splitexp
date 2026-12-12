(function (factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    globalThis.SplitLimits = api;
})(function () {
    return {
        MAX_PEOPLE: 15,
        MAX_EXPENSES: 30,
        MAX_NAME_LENGTH: 50,
        MAX_DESCRIPTION_LENGTH: 50,
        MAX_DATA_BYTES: 2048,
        TTL_MS: 30 * 24 * 60 * 60 * 1000
    };
});

// Loupe — shared domain types and small error utilities used across Node scripts,
// the Antigravity MCP server, the Orca worker, and browser client bundles.
/** Extract a concise human-readable message from an unknown thrown value. */
export function errorMessage(err) {
    if (err instanceof Error)
        return err.message;
    if (typeof err === 'object' && err !== null && 'message' in err) {
        return String(err.message);
    }
    return String(err);
}

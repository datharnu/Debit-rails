// Global test setup — polyfills for Node.js test environment
// Required for MeshJS YaciProvider faucet calls which use XMLHttpRequest internally

import { XMLHttpRequest } from "xmlhttprequest-ts";

globalThis.XMLHttpRequest = XMLHttpRequest as any;
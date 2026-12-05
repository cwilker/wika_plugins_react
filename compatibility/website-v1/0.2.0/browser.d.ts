/** Frozen public V1 types. Kept dependency-free for self-hosted website SDKs. */
type WebsiteQuote = {
    source: string;
    prefix: string;
    suffix: string;
    clipped: boolean;
    hash: string;
    length: number;
};
type WebsiteAction = {
    kind: 'like';
    url: string;
    units: 1;
    expectedPrincipal?: string;
    personalReferral?: string;
    hostReferral?: Record<string, unknown>;
} | {
    kind: 'openComments';
    url: string;
    draft?: {
        text: string;
        type?: 'question' | 'critique' | 'correction' | 'extension' | 'kudos' | null;
        quote?: WebsiteQuote;
    };
} | {
    kind: 'savePage';
    url: string;
    title?: string;
    description?: string;
} | {
    kind: 'purchase';
    order: Record<string, unknown>;
} | {
    kind: 'publishComment';
    action: Record<string, unknown>;
} | {
    kind: 'openExplore';
    pages: {
        url: string;
        title?: string;
    }[];
    position?: number;
};
type WebsiteIntent = {
    apiMajor: 1;
    id: string;
    createdAt: number;
    acceptBefore: number;
    appName: string;
    genesisHash: string;
    action: WebsiteAction;
};
type WebsiteState = 'review-required' | 'awaiting-approval' | 'approved' | 'submitting' | 'pending' | 'included' | 'finalized' | 'rejected' | 'failed' | 'unknown' | 'completed';
type WebsiteOperation = {
    id: string;
    intentId: string;
    state: WebsiteState;
    revision: number;
    opened?: boolean;
    message?: string;
    result?: {
        comment?: {
            id: string;
            revision?: string;
        };
        purchase?: {
            orderRef: string;
            txHash: string;
            blockHash: string;
            eventIndex: number;
        };
    };
};
type WebsiteCapabilities = {
    apiMajor: 1;
    features: readonly string[];
};
type WebsiteErrorCode = 'WALLET_UNAVAILABLE' | 'UNSUPPORTED_API' | 'UNSUPPORTED_CAPABILITY' | 'OBSOLETE_BRIDGE' | 'PERMISSION_REQUIRED' | 'GESTURE_REQUIRED' | 'WRONG_NETWORK' | 'INVALID_TARGET' | 'INVALID_REFERRAL' | 'CHANGED_TERMS' | 'STALE_REVISION' | 'REJECTED' | 'RATE_LIMITED' | 'SERVICE_UNAVAILABLE' | 'STORAGE_FAILURE' | 'INTENT_CONFLICT' | 'OUTCOME_UNKNOWN' | 'INVALID_REQUEST' | 'NOT_FOUND';

/** Lightweight website entry point: no React, chain connection, or account discovery on import. */

type BrowserProvider = {
    getWebsiteCapabilities: () => Promise<WebsiteCapabilities>;
    websiteRequest: (intent: WebsiteIntent) => Promise<WebsiteOperation>;
    websiteOperation: (id: string) => Promise<WebsiteOperation>;
    websiteLikes?: (input: {
        genesisHash: string;
        urls: string[];
    }) => Promise<{
        address: string;
        genesisHash: string;
        liked: string[];
    }>;
    websiteConnect: (options: {
        appName: string;
        genesisHash: string;
        permissions: ('accounts' | 'personalLikes')[];
    }) => Promise<{
        accounts: {
            address: string;
            name?: string;
        }[];
    }>;
};
declare class WikaWebsiteError extends Error {
    code: WebsiteErrorCode;
    submission: 'not-accepted' | 'may-have-occurred';
    intent?: WebsiteIntent | undefined;
    constructor(code: WebsiteErrorCode, message: string, submission?: 'not-accepted' | 'may-have-occurred', intent?: WebsiteIntent | undefined);
}
type WikaBrowserOptions = {
    appName: string;
    genesisHash: string;
    getProvider?: () => BrowserProvider | undefined;
};
declare function createWikaBrowser(options: WikaBrowserOptions): {
    prepare: () => Promise<WebsiteCapabilities>;
    createIntent: (action: WebsiteAction) => WebsiteIntent;
    request: (intent: WebsiteIntent) => Promise<WebsiteOperation>;
    getOperation: (id: string) => Promise<WebsiteOperation>;
    subscribeOperation: (id: string, listener: (operation: WebsiteOperation) => void, onError?: (error: Error) => void) => () => void;
    like: (input: Omit<Extract<WebsiteAction, {
        kind: "like";
    }>, "kind" | "units"> & {
        units?: 1;
    }) => Promise<WebsiteOperation>;
    openComments: (input: Omit<Extract<WebsiteAction, {
        kind: "openComments";
    }>, "kind">) => Promise<WebsiteOperation>;
    savePage: (input: Omit<Extract<WebsiteAction, {
        kind: "savePage";
    }>, "kind">) => Promise<WebsiteOperation>;
    purchase: (input: Omit<Extract<WebsiteAction, {
        kind: "purchase";
    }>, "kind">) => Promise<WebsiteOperation>;
    publishComment: (input: Omit<Extract<WebsiteAction, {
        kind: "publishComment";
    }>, "kind">) => Promise<WebsiteOperation>;
    editComment: (input: {
        action: Record<string, unknown>;
    }) => Promise<WebsiteOperation>;
    deleteComment: (input: {
        action: Record<string, unknown>;
    }) => Promise<WebsiteOperation>;
    openExplore: (input: Omit<Extract<WebsiteAction, {
        kind: "openExplore";
    }>, "kind">) => Promise<WebsiteOperation>;
    connect: (input?: {
        permissions?: ("accounts" | "personalLikes")[];
    }) => Promise<{
        accounts: {
            address: string;
            name?: string;
        }[];
    }>;
    getLikes: (urls: string[]) => Promise<{
        address: string;
        genesisHash: string;
        liked: string[];
    }>;
    dispose: () => void;
};
type WikaBrowser = ReturnType<typeof createWikaBrowser>;
/** Native DOM binding. Call prepare ahead of time; a click during connection never queues a write. */
declare function bindWikaButton(button: HTMLButtonElement, wallet: WikaBrowser, action: WebsiteAction | (() => WebsiteAction), onOperation: (operation: WebsiteOperation) => void, onError: (error: Error) => void): () => void;

export { type BrowserProvider, type WebsiteAction, type WebsiteCapabilities, type WebsiteErrorCode, type WebsiteIntent, type WebsiteOperation, type WebsiteState, type WikaBrowser, type WikaBrowserOptions, WikaWebsiteError, bindWikaButton, createWikaBrowser };

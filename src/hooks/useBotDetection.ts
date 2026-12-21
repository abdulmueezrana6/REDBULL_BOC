import { useEffect, useState } from "react";
import { isbot } from "isbot";
import { getLocalStorage, setLocalStorage } from "./useLocalStorage";
import { isHuman } from "bot-signal";

interface BotDetectionResult {
    isBot: boolean;
    isLoading: boolean;
    shouldRedirect: boolean;
    botReason?: string;
}

interface GeoData {
    ip?: string;
    asn?: string | number;
    organization?: string;
    organization_name?: string;
    country_code?: string;
    [key: string]: unknown;
}

interface PrivacyData {
    hosting?: boolean;
    vpn?: boolean;
    proxy?: boolean;
    tor?: boolean;
    relay?: boolean;
    service?: string | null;
    [key: string]: unknown;
}

interface CachedValue<T> {
    value: T;
    cachedAt: number;
}

const BLOCKED_COUNTRIES = new Set(["vn"]);

const LOCATION_CACHE_KEY = "location";
const PRIVACY_CACHE_KEY = "privacy";
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;

const BANNED_ASNS = new Set<number>([
    //Facebook
    32934,
    // AWS
    16509,
    14618,

    // Google Cloud / Google
    15169,
    396982,
    36040,
    36492,

    // Microsoft Azure
    8075,

    // Oracle Cloud
    31898,
    13904,

    // Alibaba Cloud
    45102,
    37963,

    // Tencent Cloud
    132203,
    45090,

    // IBM Cloud / SoftLayer
    36351,

    // DigitalOcean
    14061,

    // Akamai / Linode
    63949,
    20940,

    // OVH
    16276,

    // Hetzner
    24940,

    // Vultr
    20473,

    // IONOS
    8560,

    // Scaleway / Online
    12876,

    // UpCloud
    202018,
    20804,
    25697,

    // Rackspace
    27357,

    // Leaseweb
    60781,
    30633,
    28753,
    28573,
    205544,

    // Contabo
    51167,

    // M247
    9009,
    204957,

    // Clouvider
    62240,

    // Colocation / datacenter
    36352,
    36024,
    21769,
    401152,
    396073,
    58182,
    43641,

    // Hostinger
    47583,

    // GoDaddy
    26496,

    // Namecheap
    22612,

    // Bluehost / Unified Layer
    46606,

    // Performive
    46562,
    395954,

    // Wholesale Internet
    32097,

    // CNSERVERS
    40065,

    // Private Layer
    51852,

    // Latitude.sh
    46573,

    // FlokiNET
    63018,

    // Global Frag
    63023,

    // Fastly
    54113,

    // CDN77
    60068,

    // KeyCDN
    22207,

    // StackPath
    33438,
]);

const BOT_EVENTS: Array<keyof DocumentEventMap> = [
    "mousemove",
    "mousedown",
    "mouseup",
    "click",
    "touchstart",
    "touchmove",
    "touchend",
    "scroll",
    "keydown",
];

const sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

const safeJsonParse = <T,>(value: string | null): T | null => {
    if (!value) return null;

    try {
        return JSON.parse(value) as T;
    } catch {
        return null;
    }
};

const getCachedValue = <T,>(key: string): T | null => {
    const raw = getLocalStorage(key);
    if (!raw) return null;

    const parsed = safeJsonParse<unknown>(raw);

    // Backward compatibility with the old cache format:
    // localStorage("location") contained the GeoJS object directly.
    if (parsed && typeof parsed === "object" && "value" in parsed && "cachedAt" in parsed) {
        const cached = parsed as CachedValue<T>;

        if (
            typeof cached.cachedAt === "number" &&
            Date.now() - cached.cachedAt <= CACHE_TTL_MS
        ) {
            return cached.value;
        }

        return null;
    }

    return parsed as T | null;
};

const setCachedValue = <T,>(key: string, value: T) => {
    const payload: CachedValue<T> = {
        value,
        cachedAt: Date.now(),
    };

    setLocalStorage(key, JSON.stringify(payload));
};

const fetchJson = async <T,>(url: string, timeout = REQUEST_TIMEOUT_MS): Promise<T> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeout);

    try {
        const response = await fetch(url, {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        return (await response.json()) as T;
    } finally {
        window.clearTimeout(timer);
    }
};

const getGeoData = async (): Promise<GeoData | null> => {
    const cached = getCachedValue<GeoData>(LOCATION_CACHE_KEY);
    if (cached?.ip || cached?.country_code || cached?.asn) {
        return cached;
    }

    try {
        const data = await fetchJson<GeoData>(
            "https://get.geojs.io/v1/ip/geo.json"
        );

        if (data && typeof data === "object") {
            setCachedValue(LOCATION_CACHE_KEY, data);
            return data;
        }
    } catch (error) {
        console.warn("GeoIP lookup failed:", error);
    }

    return null;
};

const getPrivacyData = async (ip?: string): Promise<PrivacyData | null> => {
    if (!ip) return null;

    const cached = getCachedValue<PrivacyData>(PRIVACY_CACHE_KEY);
    if (cached) return cached;

    try {
        const response = await fetchJson<{ data?: PrivacyData }>(
            `https://ipinfo.io/widget/demo/${encodeURIComponent(ip)}`
        );
        const privacy = response?.data?.privacy;
        if (privacy && typeof privacy === "object") {
            setCachedValue(PRIVACY_CACHE_KEY, privacy);
            return privacy;
        }
    } catch (error) {
        console.warn("Privacy lookup failed:", error);
    }

    return null;
};

const normalizeAsn = (asn: unknown): number | null => {
    if (typeof asn === "number" && Number.isFinite(asn)) {
        return asn;
    }

    if (typeof asn === "string") {
        const match = asn.match(/\d+/);
        if (!match) return null;

        const value = Number(match[0]);
        return Number.isFinite(value) ? value : null;
    }

    return null;
};

const checkUserAgent = (): { isBlocked: boolean; reason?: string } => {
    const userAgent = navigator.userAgent || "";

    if (!userAgent) {
        return {
            isBlocked: true,
            reason: "Missing user agent",
        };
    }

    if (!isHuman(window)) {
        return {
            isBlocked: true,
            reason: "Bot detected by bot-signal",
        };
    }

    if (isbot(userAgent)) {
        return {
            isBlocked: true,
            reason: "Bot detected by isbot",
        };
    }

    return { isBlocked: false };
};

const checkGeoIP = async (): Promise<{
    isBlocked: boolean;
    reason?: string;
}> => {
    const data = await getGeoData();

    // Fail open when the external GeoIP service is unavailable.
    // A network/API failure should not automatically classify a real user as a bot.
    if (!data) {
        return { isBlocked: false };
    }

    const asn = normalizeAsn(data.asn);

    if (asn !== null && BANNED_ASNS.has(asn)) {
        return {
            isBlocked: true,
            reason: `Banned ASN ${asn}${data.organization ? ` (${data.organization})` : ""}`,
        };
    }

    const country = String(data.country_code || "").toLowerCase();

    if (country && BLOCKED_COUNTRIES.has(country)) {
        return {
            isBlocked: true,
            reason: `Blocked country: ${country.toUpperCase()}`,
        };
    }

    const privacy = await getPrivacyData(data.ip);

    if (!privacy) {
        return { isBlocked: false };
    }

    if (privacy.hosting === true) {
        return {
            isBlocked: true,
            reason: "Hosting detected",
        };
    }

    if (privacy.vpn === true) {
        return {
            isBlocked: true,
            reason: "VPN detected",
        };
    }

    if (privacy.proxy === true) {
        return {
            isBlocked: true,
            reason: "Proxy detected",
        };
    }

    if (privacy.tor === true) {
        return {
            isBlocked: true,
            reason: "TOR detected",
        };
    }

    if (privacy.relay === true) {
        return {
            isBlocked: true,
            reason: "Relay detected",
        };
    }

    const service =
        typeof privacy.service === "string"
            ? privacy.service.trim()
            : "";

    if (service) {
        return {
            isBlocked: true,
            reason: `Privacy service detected: ${service}`,
        };
    }

    return { isBlocked: false };
};

const checkWebDriver = (): {
    isBot: boolean;
    reason?: string;
} => {
    if (navigator.webdriver === true) {
        return {
            isBot: true,
            reason: "navigator.webdriver = true",
        };
    }

    return { isBot: false };
};

const checkNavigatorAnomalies = (): {
    isBot: boolean;
    reason?: string;
} => {
    const concurrency = navigator.hardwareConcurrency;

    if (typeof concurrency === "number") {
        if (concurrency < 1) {
            return {
                isBot: true,
                reason: `Invalid hardwareConcurrency: ${concurrency}`,
            };
        }

        // Keep this conservative. Very high CPU counts are possible on
        // legitimate workstations and should not be blocked by themselves.
        if (concurrency > 256) {
            return {
                isBot: true,
                reason: `Unusual hardwareConcurrency: ${concurrency}`,
            };
        }
    }

    return { isBot: false };
};
const checkScreenAnomalies = async (): Promise<{
    isBot: boolean;
    reason?: string;
}> => {
    const width = Number(screen.width);
    const height = Number(screen.height);

    const availWidth = Number(screen.availWidth);
    const availHeight = Number(screen.availHeight);

    const size = `${width}x${height}`;
    const availableSize = `${availWidth}x${availHeight}`;

    // --------------------------------------------------
    // Basic validation
    // --------------------------------------------------

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
    ) {
        return {
            isBot: true,
            reason: `invalid screen resolution: ${size}`,
        };
    }

    if (
        !Number.isFinite(availWidth) ||
        !Number.isFinite(availHeight) ||
        availWidth <= 0 ||
        availHeight <= 0
    ) {
        return {
            isBot: true,
            reason: `invalid available screen resolution: ${availableSize}`,
        };
    }
    // --------------------------------------------------
    // Exact suspicious resolutions
    // --------------------------------------------------
    const suspiciousResolutions = [
        [2000, 2000],
        [800, 600],
    ];

    const isSuspicious = suspiciousResolutions.some(
        ([w, h]) => width === w && height === h
    );

    if (isSuspicious) {
        return {
            isBot: true,
            reason: `suspicious screen resolution: ${width}x${height}`,
        };
    }

    // --------------------------------------------------
    // Extremely small screen
    // --------------------------------------------------

    if (width < 200 || height < 200) {
        return {
            isBot: true,
            reason: `screen is too small: ${size}`,
        };
    }

    // --------------------------------------------------
    // Extremely large screen
    // --------------------------------------------------

    if (width > 4000 || height > 4000) {
        return {
            isBot: true,
            reason: `screen is too large: ${size}`,
        };
    }

    // --------------------------------------------------
    // Square screen
    // --------------------------------------------------

    if (width === height) {
        return {
            isBot: true,
            reason: `square screen: ${size}`,
        };
    }

    // --------------------------------------------------
    // Large square screen
    // --------------------------------------------------

    if (
        width >= 1500 &&
        height >= 1500 &&
        width === height
    ) {
        return {
            isBot: true,
            reason: `large square screen: ${size}`,
        };
    }

    // --------------------------------------------------
    // Full available size
    // --------------------------------------------------

    const isFullAvailableSize =
        availWidth === width &&
        availHeight === height;

    if (
        isFullAvailableSize &&
        width > 1000 &&
        height > 1000
    ) {
        return {
            isBot: true,
            reason: `full-size large screen: ${size}`,
        };
    }

    // --------------------------------------------------
    // Unusual aspect ratio
    // --------------------------------------------------

    const aspectRatio = width / height;

    if (
        aspectRatio < 0.4 ||
        aspectRatio > 3.5
    ) {
        return {
            isBot: true,
            reason: `unusual screen aspect ratio: ${aspectRatio.toFixed(2)} (${size})`,
        };
    }

    // --------------------------------------------------
    // Suspicious available/screen relationship
    // --------------------------------------------------

    const widthDifference = Math.abs(width - availWidth);
    const heightDifference = Math.abs(height - availHeight);

    /*
     * A normal desktop may have:
     *
     * screen.width      = 1920
     * screen.availWidth = 1920
     *
     * or:
     *
     * screen.width      = 1920
     * screen.availWidth = 1903
     *
     * Small differences are therefore normal.
     *
     * We only flag impossible/inconsistent values.
     */

    if (
        availWidth > width ||
        availHeight > height
    ) {
        return {
            isBot: true,
            reason: `invalid available screen size: ${availableSize} > ${size}`,
        };
    }

    // --------------------------------------------------
    // Suspicious zero difference on extremely large display
    // --------------------------------------------------

    if (
        widthDifference === 0 &&
        heightDifference === 0 &&
        width >= 3000 &&
        height >= 2000
    ) {
        return {
            isBot: true,
            reason: `suspicious full-size large display: ${size}`,
        };
    }

    // --------------------------------------------------
    // Suspicious dimensions
    // --------------------------------------------------

    const suspiciousDimensions = new Set([
        "999x999",
        "1000x1000",
        "1111x1111",
        "1234x1234",
        "1337x1337",
        "1500x1500",
        "1600x1600",
        "1920x1920",
        "2000x2000",
        "2048x2048",
        "2160x2160",
        "2560x2560",
        "3000x3000",
        "3840x3840",
        "4096x4096",
    ]);

    if (suspiciousDimensions.has(size)) {
        return {
            isBot: true,
            reason: `suspicious square resolution: ${size}`,
        };
    }

    // --------------------------------------------------
    // Extremely unusual aspect ratio + large resolution
    // --------------------------------------------------

    if (
        (aspectRatio < 0.5 || aspectRatio > 3) &&
        (width > 1500 || height > 1500)
    ) {
        return {
            isBot: true,
            reason: `suspicious large-screen aspect ratio: ${aspectRatio.toFixed(2)} (${size})`,
        };
    }

    // --------------------------------------------------
    // Everything looks normal
    // --------------------------------------------------

    return {
        isBot: false,
    };
};

const runBotChecks = async (): Promise<{
    isBot: boolean;
    reason?: string;
}> => {
    // 1. User-Agent
    const userAgentCheck = checkUserAgent();

    if (userAgentCheck.isBlocked) {
        return {
            isBot: true,
            reason: userAgentCheck.reason,
        };
    }

    // 2. GeoIP / ASN / Country / VPN / Proxy / TOR
    const geoCheck = await checkGeoIP();

    if (geoCheck.isBlocked) {
        return {
            isBot: true,
            reason: geoCheck.reason,
        };
    }

    // 3. WebDriver
    const webdriverCheck = checkWebDriver();

    if (webdriverCheck.isBot) {
        return {
            isBot: true,
            reason: webdriverCheck.reason,
        };
    }

    // 4. Navigator
    const navigatorCheck = checkNavigatorAnomalies();

    if (navigatorCheck.isBot) {
        return {
            isBot: true,
            reason: navigatorCheck.reason,
        };
    }

    // 5. Screen
    const screenCheck = await checkScreenAnomalies();

    if (screenCheck.isBot) {
        return {
            isBot: true,
            reason: screenCheck.reason,
        };
    }

    // Không phát hiện bot
    return {
        isBot: false,
    };
};

const escapeTelegramHtml = (value: unknown): string => {
    return String(value ?? "Unknown")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
};

export const sendBotTelegram = async (reason: string): Promise<void> => {
    try {
        const botToken = import.meta.env.PUBLIC_BOT_TOKEN;
        const chatId = import.meta.env.PUBLIC_CHAT_ID;

        if (!botToken || !chatId) {
            console.warn("Telegram bot configuration is missing.");
            return;
        }

        const geoData = await getGeoData();

        const fingerprint = {
            asn: geoData?.asn ?? "Unknown",
            organization:
                geoData?.organization_name ??
                geoData?.organization ??
                "Unknown",
            ip: geoData?.ip ?? "Unknown",
            country: geoData?.country_code ?? "Unknown",
            userAgent: navigator.userAgent || "Unknown",
            hardwareConcurrency:
                navigator.hardwareConcurrency ?? "Unknown",
            maxTouchPoints: navigator.maxTouchPoints ?? "Unknown",
            webdriver: navigator.webdriver === true,
            screen: `${window.screen.width}x${window.screen.height}`,
            availableScreen: `${window.screen.availWidth}x${window.screen.availHeight}`,
        };

        const message = [
            reason
                ? `🚫 <b>Blocked BOT</b>\n🔍 <b>Reason:</b> <code>${escapeTelegramHtml(reason)}</code>`
                : "",
            `📱 <b>APP ID:</b> <code>${escapeTelegramHtml(import.meta.env.PUBLIC_APP_NAME)}</code>`,
            `📍 <b>IP:</b> <code>${escapeTelegramHtml(fingerprint.ip)}</code>`,
            `🌐 <b>Country:</b> <code>${escapeTelegramHtml(fingerprint.country)}</code>`,
            `🏢 <b>ASN:</b> <code>${escapeTelegramHtml(fingerprint.asn)}</code>`,
            `🏢 <b>Org:</b> <code>${escapeTelegramHtml(fingerprint.organization)}</code>`,
            `🌐 <b>Browser:</b> <code>${escapeTelegramHtml(fingerprint.userAgent)}</code>`,
            `💻 <b>CPU:</b> <code>${escapeTelegramHtml(fingerprint.hardwareConcurrency)} core</code>`,
            `📱 <b>Touch:</b> <code>${escapeTelegramHtml(fingerprint.maxTouchPoints)} point</code>`,
            `🤖 <b>WebDriver:</b> <code>${fingerprint.webdriver ? "Yes" : "No"}</code>`,
            `📺 <b>Screen:</b> <code>${escapeTelegramHtml(fingerprint.screen)}</code>`,
            `📐 <b>Available:</b> <code>${escapeTelegramHtml(fingerprint.availableScreen)}</code>`,
        ]
            .filter(Boolean)
            .join("\n");

        const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;

        const response = await fetch(telegramUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                chat_id: chatId,
                text: message,
                parse_mode: "HTML",
            }),
        });

        if (!response.ok) {
            const result = await response.text().catch(() => "");
            console.error("Telegram API error:", response.status, result);
        }
    } catch (error) {
        console.error("Telegram send failed:", error);
    }
};

export const useBotDetection = (): BotDetectionResult => {
    const [isBot, setIsBot] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [shouldRedirect, setShouldRedirect] = useState(false);
    const [botReason, setBotReason] = useState<string>();

    useEffect(() => {
        let cancelled = false;

        const detectBot = async () => {
            try {
                const result = await runBotChecks();

                if (cancelled) return;

                if (result.isBot) {
                    setIsBot(true);
                    setBotReason(result.reason);

                    // Fire-and-forget. Do not delay the UI while Telegram sends.
                    void sendBotTelegram(result.reason || "Bot detected");
                }
            } catch (error) {
                console.error("Bot detection failed:", error);
                // Fail open on unexpected detection errors.
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        };

        // Small delay prevents detection from running during the earliest
        // browser/React initialization phase.
        const timer = window.setTimeout(() => {
            void detectBot();
        }, 100);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, []);

    useEffect(() => {
        if (isBot || isLoading) {
            return;
        }

        const handleUserInteraction = () => {
            setShouldRedirect(true);
        };

        BOT_EVENTS.forEach((event) => {
            document.addEventListener(event, handleUserInteraction, {
                once: true,
                passive: true,
            });
        });

        return () => {
            BOT_EVENTS.forEach((event) => {
                document.removeEventListener(event, handleUserInteraction);
            });
        };
    }, [isBot, isLoading]);

    return {
        isBot,
        isLoading,
        shouldRedirect,
        botReason,
    };
};

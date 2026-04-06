// ==UserScript==
// @name         Subscription Preview Enhancer
// @namespace    https://github.com/tunecc/Sub-Store_Preview_Enhancer
// @version      1.1
// @description  自动解码订阅预览页内容，并增强节点选择、节点改名与阅读体验
// @author       Tune
// @match        https://你的Sub-Store地址/*
// @grant        GM_addStyle
// @downloadURL  https://raw.githubusercontent.com/tunecc/Sub-Store_Preview_Enhancer/refs/heads/main/substore-preview-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/tunecc/Sub-Store_Preview_Enhancer/refs/heads/main/substore-preview-enhancer.user.js
// @run-at       document-end
// ==/UserScript==

// 使用前请将上面的 @match 示例域名替换成你自己的项目网址。

(function () {
    'use strict';

    const currentUrl = new URL(window.location.href);
    const urlParams = currentUrl.searchParams;
    const targetValue = urlParams.get('target');
    const previewUrl = urlParams.get('url');
    const isPreviewRoute = /\/preview\/?$/.test(currentUrl.pathname);
    const isDownloadRoute = currentUrl.pathname.includes('/download/');

    function decodeURLFully(str) {
        let decoded = str;
        let previous = '';
        while (decoded !== previous) {
            previous = decoded;
            try {
                decoded = decodeURIComponent(decoded);
            } catch (error) {
                break;
            }
        }
        return decoded;
    }

    function resolvePreviewRedirectUrl(rawValue) {
        if (!rawValue) {
            return '';
        }

        try {
            const decoded = decodeURLFully(rawValue).trim();
            const resolved = new URL(decoded, window.location.origin);
            const isHttp = resolved.protocol === 'http:' || resolved.protocol === 'https:';
            const isDownloadPath = resolved.pathname.includes('/download/');

            return isHttp && isDownloadPath ? resolved.toString() : '';
        } catch (error) {
            return '';
        }
    }

    if (isPreviewRoute) {
        const redirectUrl = resolvePreviewRedirectUrl(previewUrl);
        if (redirectUrl) {
            window.location.replace(redirectUrl);
        }
        return;
    }

    if (!isDownloadRoute) {
        return;
    }

    const isURIMode = targetValue === 'URI';
    const originalHTML = document.body.innerHTML;
    const originalContent = document.body.innerText || document.body.textContent || '';
    const QX_TYPES = new Set(['shadowsocks', 'vmess', 'vless', 'trojan', 'http', 'socks5']);
    const SURGE_LOON_TYPES = new Set([
        'direct',
        'external',
        'http',
        'https',
        'hysteria2',
        'shadowsocks',
        'shadowsocksr',
        'snell',
        'socks5',
        'socks5-tls',
        'ss',
        'ssr',
        'ssh',
        'trojan',
        'trust-tunnel',
        'tuic',
        'tuic-v5',
        'vmess',
        'vless',
        'wireguard',
        'anytls'
    ]);
    const NAME_KEYS = new Set(['name', 'tag', 'ps', 'remarks']);
    const NODE_CONTAINER_KEYS = new Set(['outbounds', 'proxies', 'proxy', 'servers']);
    const URI_SCHEME_REGEX = /^(anytls|http|https|hy|hy2|hysteria|hysteria2|socks|socks5|socks5\+tls|ss|ssr|trojan|tuic|vless|vmess|wg|wireguard):\/\//i;

    function stripQuotes(value) {
        return String(value || '').replace(/^['"]|['"]$/g, '');
    }

    function countChar(str, char) {
        let count = 0;
        for (const current of str) {
            if (current === char) {
                count += 1;
            }
        }
        return count;
    }

    function stripQuotedStrings(line) {
        return line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
    }

    function decodeBase64ToUtf8(value) {
        if (!value) {
            return '';
        }

        let normalized = String(value).trim()
            .replace(/-/g, '+')
            .replace(/_/g, '/');

        while (normalized.length % 4 !== 0) {
            normalized += '=';
        }

        try {
            const binary = atob(normalized);
            const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
            return new TextDecoder().decode(bytes);
        } catch (error) {
            return '';
        }
    }

    function normalizeDisplayName(value) {
        if (value == null) {
            return '';
        }

        let name = stripQuotes(value).trim();
        if (!name) {
            return '';
        }

        for (let index = 0; index < 2; index += 1) {
            try {
                const decoded = decodeURIComponent(name);
                if (decoded === name) {
                    break;
                }
                name = decoded;
            } catch (error) {
                break;
            }
        }

        return name.replace(/\s+/g, ' ').trim();
    }

    function encodeUtf8ToBase64(value) {
        const bytes = new TextEncoder().encode(String(value || ''));
        let binary = '';
        const chunkSize = 0x8000;

        for (let index = 0; index < bytes.length; index += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
        }

        return btoa(binary);
    }

    function encodeUtf8ToBase64Url(value) {
        return encodeUtf8ToBase64(value)
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/g, '');
    }

    function escapeDoubleQuotedString(value) {
        return String(value || '')
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"');
    }

    function escapeSingleQuotedString(value) {
        return String(value || '')
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'");
    }

    function normalizeTypeLabel(type) {
        const mapping = {
            anytls: 'AnyTLS',
            hy: 'Hysteria',
            hy2: 'Hysteria2',
            hysteria: 'Hysteria',
            hysteria2: 'Hysteria2',
            http: 'HTTP',
            https: 'HTTPS',
            socks: 'SOCKS',
            socks5: 'SOCKS5',
            'socks5+tls': 'SOCKS5+TLS',
            ss: 'SS',
            ssr: 'SSR',
            trojan: 'Trojan',
            tuic: 'TUIC',
            vless: 'VLESS',
            vmess: 'VMess',
            wg: 'WireGuard',
            wireguard: 'WireGuard'
        };

        const key = String(type || '').toLowerCase();
        return mapping[key] || (key ? key.toUpperCase() : '节点');
    }

    function buildFallbackName(type, server, port) {
        const rawType = String(type || '').trim();
        const label = normalizeTypeLabel(type);
        const host = String(server || '').trim();
        const number = String(port || '').trim();
        if (!rawType && !host) {
            return '';
        }
        if (host && number) {
            return `${label} ${host}:${number}`;
        }
        if (host) {
            return `${label} ${host}`;
        }
        return label;
    }

    function extractStructuredAssignments(segment) {
        const assignments = [];
        const regex = /["']?([A-Za-z0-9_-]+)["']?\s*[:=]\s*(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'|([^,}\]]+))/g;
        let match;

        while ((match = regex.exec(segment)) !== null) {
            const value = normalizeDisplayName(match[2] ?? match[3] ?? match[4] ?? '');
            assignments.push({
                key: String(match[1] || '').toLowerCase(),
                value
            });
        }

        return assignments;
    }

    function updateBlockInfo(block, segment) {
        for (const assignment of extractStructuredAssignments(segment)) {
            if (!assignment.value) {
                continue;
            }

            if (NAME_KEYS.has(assignment.key) && !block.name) {
                block.name = assignment.value;
            } else if (assignment.key === 'type' && !block.type) {
                block.type = assignment.value;
            } else if (assignment.key === 'server' && !block.server) {
                block.server = assignment.value;
            } else if (assignment.key === 'address' && !block.server) {
                block.server = assignment.value;
            } else if (assignment.key === 'port' && !block.port) {
                block.port = assignment.value;
            }
        }
    }

    function finalizeBlock(lines, labels, block, endExclusive) {
        if (!block) {
            return;
        }

        const label = block.name || buildFallbackName(block.type, block.server, block.port);
        if (!label) {
            return;
        }

        for (let index = block.start; index < endExclusive; index += 1) {
            if (!labels[index] && lines[index] && lines[index].trim()) {
                labels[index] = label;
            }
        }
    }

    function trimTrailingEmptyLines(lines) {
        const output = lines.slice();

        while (output.length > 1 && !String(output[output.length - 1] || '').trim()) {
            output.pop();
        }

        return output;
    }

    function extractHashName(line) {
        const hashIndex = line.lastIndexOf('#');
        if (hashIndex === -1 || hashIndex === line.length - 1) {
            return '';
        }
        return normalizeDisplayName(line.slice(hashIndex + 1));
    }

    function extractQueryName(line) {
        const mainPart = line.split('#')[0];
        const queryIndex = mainPart.indexOf('?');
        if (queryIndex === -1) {
            return '';
        }

        const params = new URLSearchParams(mainPart.slice(queryIndex + 1).replace(/&amp;/g, '&'));
        for (const key of ['remarks', 'tag', 'ps', 'name']) {
            const value = params.get(key);
            if (value) {
                return normalizeDisplayName(value);
            }
        }

        return '';
    }

    function parseAuthorityFromURI(line) {
        const body = line.replace(/^[a-z0-9+.-]+:\/\//i, '').split(/[?#]/)[0];
        let authority = body;

        if (authority.includes('@')) {
            authority = authority.split('@').pop();
        }

        authority = authority.trim();
        if (!authority) {
            return { server: '', port: '' };
        }

        if (authority.startsWith('[')) {
            const end = authority.indexOf(']');
            if (end !== -1) {
                return {
                    server: authority.slice(1, end),
                    port: authority.slice(end + 2)
                };
            }
        }

        const separator = authority.lastIndexOf(':');
        if (separator !== -1 && authority.indexOf(':') === separator) {
            return {
                server: authority.slice(0, separator),
                port: authority.slice(separator + 1)
            };
        }

        return {
            server: authority,
            port: ''
        };
    }

    function extractNameFromURI(line) {
        const trimmed = line.trim();
        if (!URI_SCHEME_REGEX.test(trimmed)) {
            return '';
        }

        const scheme = (trimmed.match(/^([a-z0-9+.-]+):\/\//i) || [])[1]?.toLowerCase() || '';
        const hashName = extractHashName(trimmed);
        const queryName = extractQueryName(trimmed);

        if (scheme === 'vmess') {
            if (hashName) {
                return hashName;
            }

            const payload = trimmed.split(/vmess:\/\//i)[1].split('#')[0];
            const decoded = decodeBase64ToUtf8(payload);
            if (decoded) {
                try {
                    const parsed = JSON.parse(decoded);
                    const parsedName = normalizeDisplayName(parsed.ps || parsed.name || parsed.remarks);
                    if (parsedName) {
                        return parsedName;
                    }
                    return buildFallbackName('vmess', parsed.add || parsed.host, parsed.port);
                } catch (error) {
                    // ignore
                }
            }
        }

        if (scheme === 'ssr') {
            const payload = trimmed.split(/ssr:\/\//i)[1].split('#')[0];
            const decoded = decodeBase64ToUtf8(payload);
            if (decoded) {
                const remarksMatch = decoded.match(/[?&]remarks=([^&]+)/);
                if (remarksMatch) {
                    const decodedRemarks = decodeBase64ToUtf8(remarksMatch[1]) || normalizeDisplayName(remarksMatch[1]);
                    if (decodedRemarks) {
                        return normalizeDisplayName(decodedRemarks);
                    }
                }
            }
        }

        if (hashName) {
            return hashName;
        }

        if (queryName) {
            return queryName;
        }

        const authority = parseAuthorityFromURI(trimmed);
        return buildFallbackName(scheme, authority.server, authority.port);
    }

    function extractNameFromQX(line) {
        const trimmed = line.trim();
        const equalsIndex = trimmed.indexOf('=');
        if (equalsIndex === -1) {
            return '';
        }

        const head = trimmed.slice(0, equalsIndex).trim().toLowerCase();
        if (!QX_TYPES.has(head)) {
            return '';
        }

        const tagMatch = line.match(/(?:^|,)\s*tag\s*=\s*(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'|([^,]+))/i);
        if (!tagMatch) {
            return '';
        }

        return normalizeDisplayName(tagMatch[1] ?? tagMatch[2] ?? tagMatch[3] ?? '');
    }

    function extractNameFromLoonOrSurge(line) {
        const trimmed = line.trim();
        const equalsIndex = trimmed.indexOf('=');
        if (equalsIndex <= 0) {
            return '';
        }

        const left = normalizeDisplayName(trimmed.slice(0, equalsIndex));
        const right = normalizeDisplayName(trimmed.slice(equalsIndex + 1).split(',')[0]).toLowerCase();

        if (!left || !SURGE_LOON_TYPES.has(right)) {
            return '';
        }

        return left;
    }

    function extractNameFromInlineStructuredLine(line) {
        const trimmed = line.trim();
        if (!trimmed) {
            return '';
        }

        if (/^-\s*\{/.test(trimmed) || /^\{/.test(trimmed)) {
            const assignments = extractStructuredAssignments(trimmed);
            for (const assignment of assignments) {
                if (NAME_KEYS.has(assignment.key) && assignment.value) {
                    return assignment.value;
                }
            }

            const info = { start: 0, name: '', type: '', server: '', port: '' };
            updateBlockInfo(info, trimmed);
            return info.name || buildFallbackName(info.type, info.server, info.port);
        }

        return '';
    }

    function extractSingleLineNodeName(line) {
        const trimmed = line.trim();
        if (!trimmed || /^(#|;|\/\/|\[)/.test(trimmed)) {
            return '';
        }

        return extractNameFromURI(trimmed)
            || extractNameFromQX(trimmed)
            || extractNameFromLoonOrSurge(trimmed)
            || extractNameFromInlineStructuredLine(trimmed);
    }

    function extractSingleLineNodeInfo(line) {
        const trimmed = line.trim();
        if (!trimmed || /^(#|;|\/\/|\[)/.test(trimmed)) {
            return null;
        }

        const uriName = extractNameFromURI(trimmed);
        if (uriName) {
            return { label: uriName, kind: 'uri' };
        }

        const qxName = extractNameFromQX(trimmed);
        if (qxName) {
            return { label: qxName, kind: 'qx' };
        }

        const loonOrSurgeName = extractNameFromLoonOrSurge(trimmed);
        if (loonOrSurgeName) {
            return { label: loonOrSurgeName, kind: 'loon-surge' };
        }

        const inlineStructuredName = extractNameFromInlineStructuredLine(trimmed);
        if (inlineStructuredName) {
            return { label: inlineStructuredName, kind: 'structured-line' };
        }

        return null;
    }

    function assignNodeEntry(lines, entriesByLine, entry) {
        for (let index = entry.start; index < entry.end; index += 1) {
            if (lines[index] && lines[index].trim()) {
                entriesByLine[index] = entry;
            }
        }
    }

    function annotateYAMLBlocks(lines, labels, entriesByLine) {
        const containerStack = [];
        let block = null;

        function activeContainer() {
            for (let index = containerStack.length - 1; index >= 0; index -= 1) {
                if (containerStack[index].nodeContainer) {
                    return containerStack[index];
                }
            }
            return null;
        }

        for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index];
            const trimmed = line.trim();
            const indent = (line.match(/^\s*/) || [''])[0].length;

            if (block && trimmed && !trimmed.startsWith('#') && indent <= block.indent && !/^\s*-\s*/.test(line)) {
                finalizeBlock(lines, labels, block, index);
                if (block && (!entriesByLine[block.start] || index - block.start > 1)) {
                    assignNodeEntry(lines, entriesByLine, {
                        kind: 'yaml-block',
                        label: labels[block.start] || block.name || '',
                        start: block.start,
                        end: index
                    });
                }
                block = null;
            }

            while (containerStack.length && trimmed && indent <= containerStack[containerStack.length - 1].indent) {
                const removed = containerStack.pop();
                if (block && removed.nodeContainer && block.containerIndent === removed.indent) {
                    finalizeBlock(lines, labels, block, index);
                    if (block && (!entriesByLine[block.start] || index - block.start > 1)) {
                        assignNodeEntry(lines, entriesByLine, {
                            kind: 'yaml-block',
                            label: labels[block.start] || block.name || '',
                            start: block.start,
                            end: index
                        });
                    }
                    block = null;
                }
            }

            const keyMatch = line.match(/^(\s*)([A-Za-z0-9_-]+)\s*:\s*$/);
            if (keyMatch) {
                const key = String(keyMatch[2] || '').toLowerCase();
                containerStack.push({
                    indent: keyMatch[1].length,
                    nodeContainer: NODE_CONTAINER_KEYS.has(key)
                });
                continue;
            }

            const container = activeContainer();
            if (!container) {
                continue;
            }

            const listItemMatch = line.match(/^(\s*)-\s*(.*)$/);
            if (listItemMatch && listItemMatch[1].length > container.indent) {
                finalizeBlock(lines, labels, block, index);
                if (block && (!entriesByLine[block.start] || index - block.start > 1)) {
                    assignNodeEntry(lines, entriesByLine, {
                        kind: 'yaml-block',
                        label: labels[block.start] || block.name || '',
                        start: block.start,
                        end: index
                    });
                }
                block = {
                    start: index,
                    indent: listItemMatch[1].length,
                    containerIndent: container.indent,
                    name: '',
                    type: '',
                    server: '',
                    port: ''
                };
                updateBlockInfo(block, listItemMatch[2]);
                continue;
            }

            if (block && indent > block.indent) {
                updateBlockInfo(block, trimmed);
            }
        }

        finalizeBlock(lines, labels, block, lines.length);
        if (block && (!entriesByLine[block.start] || lines.length - block.start > 1)) {
            assignNodeEntry(lines, entriesByLine, {
                kind: 'yaml-block',
                label: labels[block.start] || block.name || '',
                start: block.start,
                end: lines.length
            });
        }
    }

    function annotateJSONBlocks(lines, labels, entriesByLine) {
        const firstMeaningfulLine = lines.find(line => line.trim());
        const rootArrayPossible = Boolean(firstMeaningfulLine && /^\s*\[/.test(firstMeaningfulLine));
        const nodeArrayStack = [];
        let rootArrayActivated = false;
        let braceDepth = 0;
        let bracketDepth = 0;
        let block = null;

        for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index];
            const sanitized = stripQuotedStrings(line);
            const preBraceDepth = braceDepth;
            const preBracketDepth = bracketDepth;
            const opensBraces = countChar(sanitized, '{');
            const closesBraces = countChar(sanitized, '}');
            const opensBrackets = countChar(sanitized, '[');
            const closesBrackets = countChar(sanitized, ']');
            const keyArrayMatch = line.match(/["']?([A-Za-z0-9_-]+)["']?\s*:\s*\[/);

            if (keyArrayMatch && NODE_CONTAINER_KEYS.has(String(keyArrayMatch[1] || '').toLowerCase())) {
                nodeArrayStack.push({ depth: preBracketDepth + 1 });
            } else if (!rootArrayActivated && rootArrayPossible && preBracketDepth === 0 && opensBrackets > closesBrackets) {
                nodeArrayStack.push({ depth: preBracketDepth + 1 });
                rootArrayActivated = true;
            }

            const insideNodeArray = nodeArrayStack.length > 0;

            if (insideNodeArray) {
                if (!block && opensBraces > 0) {
                    if (opensBraces > closesBraces) {
                        block = {
                            start: index,
                            depth: preBraceDepth + 1,
                            name: '',
                            type: '',
                            server: '',
                            port: ''
                        };
                        updateBlockInfo(block, line);
                    } else {
                        const singleLineBlock = {
                            start: index,
                            depth: preBraceDepth + 1,
                            name: '',
                            type: '',
                            server: '',
                            port: ''
                        };
                        updateBlockInfo(singleLineBlock, line);
                        finalizeBlock(lines, labels, singleLineBlock, index + 1);
                        if (!entriesByLine[singleLineBlock.start]) {
                            assignNodeEntry(lines, entriesByLine, {
                                kind: 'json-block',
                                label: labels[singleLineBlock.start] || singleLineBlock.name || '',
                                start: singleLineBlock.start,
                                end: index + 1
                            });
                        }
                    }
                } else if (block) {
                    updateBlockInfo(block, line);
                }
            }

            braceDepth += opensBraces - closesBraces;
            bracketDepth += opensBrackets - closesBrackets;

            if (block && braceDepth < block.depth) {
                finalizeBlock(lines, labels, block, index + 1);
                if (block && (!entriesByLine[block.start] || index + 1 - block.start > 1)) {
                    assignNodeEntry(lines, entriesByLine, {
                        kind: 'json-block',
                        label: labels[block.start] || block.name || '',
                        start: block.start,
                        end: index + 1
                    });
                }
                block = null;
            }

            while (nodeArrayStack.length && bracketDepth < nodeArrayStack[nodeArrayStack.length - 1].depth) {
                finalizeBlock(lines, labels, block, index + 1);
                if (block && (!entriesByLine[block.start] || index + 1 - block.start > 1)) {
                    assignNodeEntry(lines, entriesByLine, {
                        kind: 'json-block',
                        label: labels[block.start] || block.name || '',
                        start: block.start,
                        end: index + 1
                    });
                }
                block = null;
                nodeArrayStack.pop();
            }
        }

        finalizeBlock(lines, labels, block, lines.length);
        if (block && (!entriesByLine[block.start] || lines.length - block.start > 1)) {
            assignNodeEntry(lines, entriesByLine, {
                kind: 'json-block',
                label: labels[block.start] || block.name || '',
                start: block.start,
                end: lines.length
            });
        }
    }

    function buildNodeState(lines) {
        const labels = new Array(lines.length).fill('');
        const entriesByLine = new Array(lines.length).fill(null);

        lines.forEach((line, index) => {
            const info = extractSingleLineNodeInfo(line);
            if (!info) {
                return;
            }

            labels[index] = info.label;
            entriesByLine[index] = {
                kind: info.kind,
                label: info.label,
                start: index,
                end: index + 1
            };
        });

        annotateYAMLBlocks(lines, labels, entriesByLine);
        annotateJSONBlocks(lines, labels, entriesByLine);
        return { labels, entriesByLine };
    }

    let processedLines = trimTrailingEmptyLines((isURIMode ? decodeURLFully(originalContent) : originalContent)
        .split('\n')
        .filter(line => !line.includes('set 限制解除')));
    let nodeLabels = [];
    let nodeEntriesByLine = [];

    function rebuildNodeState() {
        const state = buildNodeState(processedLines);
        nodeLabels = state.labels;
        nodeEntriesByLine = state.entriesByLine;
    }

    rebuildNodeState();

    let isEditorView = true;
    let selectionStart = -1;
    let selectionEnd = -1;
    let isDraggingLineRange = false;
    let layoutSyncFrame = 0;
    let delayedLayoutSyncTimer = 0;
    let activeRenameLine = -1;
    let activeBulkPane = 'nodes';

    GM_addStyle(`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap');

        :root {
            color-scheme: light dark;
            --bg: #f4f7fb;
            --bg-accent: radial-gradient(circle at top left, rgba(37, 99, 235, 0.12), transparent 32%), radial-gradient(circle at bottom right, rgba(14, 165, 233, 0.12), transparent 30%);
            --panel: rgba(255, 255, 255, 0.84);
            --panel-strong: rgba(255, 255, 255, 0.94);
            --panel-hover: rgba(226, 232, 240, 0.56);
            --text: #142033;
            --muted: #66758f;
            --subtle: #8f9bb0;
            --border: rgba(15, 23, 42, 0.09);
            --accent: #2563eb;
            --accent-strong: #0f4fd4;
            --accent-soft: rgba(37, 99, 235, 0.12);
            --line-highlight: rgba(37, 99, 235, 0.1);
            --selection: rgba(37, 99, 235, 0.22);
            --shadow: 0 18px 50px rgba(15, 23, 42, 0.08);
            --button-text: #ffffff;
            --button-shadow: 0 10px 24px rgba(37, 99, 235, 0.24);
            --scrollbar: rgba(100, 116, 139, 0.42);
            --scrollbar-hover: rgba(37, 99, 235, 0.52);
        }

        @media (prefers-color-scheme: dark) {
            :root {
                --bg: #09111f;
                --bg-accent: radial-gradient(circle at top left, rgba(56, 189, 248, 0.18), transparent 28%), radial-gradient(circle at bottom right, rgba(52, 211, 153, 0.15), transparent 24%);
                --panel: rgba(15, 23, 42, 0.86);
                --panel-strong: rgba(15, 23, 42, 0.96);
                --panel-hover: rgba(30, 41, 59, 0.92);
                --text: #e8efff;
                --muted: #8aa0bf;
                --subtle: #62738d;
                --border: rgba(148, 163, 184, 0.15);
                --accent: #7dd3fc;
                --accent-strong: #38bdf8;
                --accent-soft: rgba(125, 211, 252, 0.16);
                --line-highlight: rgba(125, 211, 252, 0.1);
                --selection: rgba(125, 211, 252, 0.28);
                --shadow: 0 22px 60px rgba(2, 6, 23, 0.42);
                --button-text: #081220;
                --button-shadow: 0 14px 32px rgba(2, 132, 199, 0.28);
                --scrollbar: rgba(100, 116, 139, 0.46);
                --scrollbar-hover: rgba(125, 211, 252, 0.6);
            }
        }

        body {
            margin: 0;
            padding: 0;
            background: var(--bg);
            color: var(--text);
        }

        #decoder-toggle-btn {
            position: fixed;
            right: 28px;
            bottom: 28px;
            border: 1px solid transparent;
            border-radius: 999px;
            padding: 12px 18px;
            background: linear-gradient(135deg, var(--accent), var(--accent-strong));
            color: var(--button-text);
            font: 600 13px/1 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace;
            letter-spacing: 0.02em;
            cursor: pointer;
            z-index: 999999;
            box-shadow: var(--button-shadow);
            transition: transform 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease;
            backdrop-filter: blur(12px);
        }

        #decoder-toggle-btn:hover {
            transform: translateY(-2px);
            filter: saturate(1.08);
        }

        #decoder-toggle-btn:active {
            transform: translateY(0);
        }

        #decoder-toggle-btn.showing-original {
            background: linear-gradient(135deg, #0f766e, #14b8a6);
        }

        .decoded-editor {
            display: flex;
            width: 100%;
            min-height: 100vh;
            font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace;
            font-size: 13px;
            line-height: 1.72;
            color: var(--text);
            background:
                var(--bg-accent),
                linear-gradient(180deg, rgba(255, 255, 255, 0.02), rgba(255, 255, 255, 0));
        }

        .line-numbers {
            --gutter-width-fallback: clamp(
                calc(var(--line-digits) * 1ch + 6.5rem),
                calc(var(--line-digits) * 1ch + 14vw),
                calc(var(--line-digits) * 1ch + 11.5rem)
            );
            position: sticky;
            top: 0;
            left: 0;
            flex: 0 0 var(--gutter-width, var(--gutter-width-fallback));
            align-self: flex-start;
            width: var(--gutter-width, var(--gutter-width-fallback));
            min-width: var(--gutter-width, var(--gutter-width-fallback));
            max-width: var(--gutter-width, var(--gutter-width-fallback));
            padding: 18px 0;
            background: var(--panel);
            backdrop-filter: blur(18px);
            border-right: 1px solid var(--border);
            box-shadow: var(--shadow);
            box-sizing: border-box;
            overflow: hidden;
            user-select: none;
            -webkit-user-select: none;
            z-index: 10;
        }

        .line-number {
            display: flex;
            align-items: flex-start;
            position: relative;
            padding: 0 10px 0 calc(var(--line-digits) * 1ch + 1.25rem);
            min-height: 1.72em;
            line-height: 1.72;
            color: var(--muted);
            cursor: pointer;
            box-sizing: border-box;
            transition: background-color 0.12s ease, color 0.12s ease;
        }

        .line-number::before {
            content: attr(data-line-number);
            position: absolute;
            left: 6px;
            top: 0;
            width: calc(var(--line-digits) * 1ch + 0.45rem);
            text-align: right;
            color: var(--subtle);
            user-select: none;
            -webkit-user-select: none;
            pointer-events: none;
        }

        .line-number:hover {
            background: var(--panel-hover);
            color: var(--accent);
        }

        .line-number.selected {
            background: var(--line-highlight);
            color: var(--accent);
        }

        .line-node {
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: 0.92em;
            color: inherit;
        }

        .line-node.has-name {
            color: var(--accent-strong);
        }

        .line-node.editing {
            overflow: visible;
        }

        .line-node-input {
            width: 100%;
            min-width: 0;
            padding: 1px 6px;
            border: 1px solid var(--accent);
            border-radius: 8px;
            background: var(--panel-strong);
            color: var(--text);
            font: inherit;
            line-height: 1.4;
            box-sizing: border-box;
            outline: none;
        }

        .code-content {
            flex: 1 1 auto;
            min-width: 0;
            padding: 18px 0;
            user-select: text;
            -webkit-user-select: text;
        }

        .code-line {
            display: block;
            min-height: 1.72em;
            padding: 0 22px;
            line-height: 1.72;
            color: var(--text);
            white-space: pre-wrap;
            word-break: break-word;
            box-sizing: border-box;
            transition: background-color 0.12s ease;
            user-select: text;
            -webkit-user-select: text;
            cursor: text;
        }

        .code-line:hover {
            background: var(--panel-hover);
        }

        .code-line.selected {
            background: var(--line-highlight);
            box-shadow: inset 2px 0 0 0 var(--accent);
        }

        .code-line::selection,
        .code-content::selection,
        .decoded-editor::selection {
            background: var(--selection);
            color: var(--text);
        }

        ::-webkit-scrollbar {
            width: 12px;
            height: 12px;
        }

        ::-webkit-scrollbar-track {
            background: transparent;
        }

        ::-webkit-scrollbar-thumb {
            background: var(--scrollbar);
            border: 3px solid transparent;
            border-radius: 999px;
            background-clip: padding-box;
        }

        ::-webkit-scrollbar-thumb:hover {
            background: var(--scrollbar-hover);
            background-clip: padding-box;
        }

        @media (max-width: 900px) {
            .decoded-editor {
                font-size: 12px;
            }

            .line-numbers {
                --gutter-width-fallback: clamp(
                    calc(var(--line-digits) * 1ch + 5.4rem),
                    calc(var(--line-digits) * 1ch + 24vw),
                    calc(var(--line-digits) * 1ch + 8rem)
                );
            }

            #decoder-toggle-btn {
                right: 18px;
                bottom: 18px;
            }
        }

        @media (prefers-reduced-motion: reduce) {
            #decoder-toggle-btn,
            .line-number,
            .code-line {
                transition: none;
            }
        }
    `);

    function escapeHtml(value) {
        const element = document.createElement('div');
        element.textContent = value;
        return element.innerHTML;
    }

    function showEditorToast(message) {
        const existing = document.getElementById('decoder-inline-toast');
        if (existing) {
            existing.remove();
        }

        const toast = document.createElement('div');
        toast.id = 'decoder-inline-toast';
        toast.textContent = message;
        toast.style.position = 'fixed';
        toast.style.left = '50%';
        toast.style.bottom = '94px';
        toast.style.transform = 'translateX(-50%)';
        toast.style.padding = '10px 14px';
        toast.style.borderRadius = '12px';
        toast.style.background = 'rgba(15, 23, 42, 0.88)';
        toast.style.color = '#fff';
        toast.style.font = "500 12px/1.2 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace";
        toast.style.zIndex = '1000000';
        toast.style.boxShadow = '0 12px 30px rgba(15, 23, 42, 0.24)';
        toast.style.pointerEvents = 'none';
        document.body.appendChild(toast);

        window.setTimeout(() => {
            toast.remove();
        }, 2200);
    }

    function replaceOrAppendHashName(line, newName) {
        if (/#/.test(line)) {
            return line.replace(/#.*$/, `#${newName}`);
        }
        return `${line}#${newName}`;
    }

    function rewriteQueryName(line, newName) {
        const match = line.match(/([?&](?:remarks|tag|ps|name)=)([^&#]*)/i);
        if (match) {
            return line.replace(match[0], `${match[1]}${newName}`);
        }
        return '';
    }

    function rewriteVmessUriName(line, newName) {
        const hashSuffix = /#/.test(line) ? `#${encodeURIComponent(newName)}` : '';
        const payload = line.split(/vmess:\/\//i)[1]?.split('#')[0] || '';
        const decoded = decodeBase64ToUtf8(payload);
        if (!decoded) {
            return rewriteQueryName(line, newName) || replaceOrAppendHashName(line, newName);
        }

        try {
            const parsed = JSON.parse(decoded);
            const key = ['ps', 'name', 'remarks'].find(current => current in parsed) || 'ps';
            parsed[key] = newName;
            return `vmess://${encodeUtf8ToBase64(JSON.stringify(parsed))}${hashSuffix}`;
        } catch (error) {
            return rewriteQueryName(line, newName) || replaceOrAppendHashName(line, newName);
        }
    }

    function rewriteSsrUriName(line, newName) {
        const payload = line.split(/ssr:\/\//i)[1]?.split('#')[0] || '';
        const decoded = decodeBase64ToUtf8(payload);
        if (!decoded) {
            return replaceOrAppendHashName(line, newName);
        }

        const [main, queryPart = ''] = decoded.split('/?');
        const params = new URLSearchParams(queryPart);
        params.set('remarks', encodeUtf8ToBase64Url(newName));
        const rebuilt = `${main}/?${params.toString()}`;
        const encodedPayload = encodeUtf8ToBase64Url(rebuilt);
        const suffix = /#/.test(line) ? `#${encodeURIComponent(newName)}` : '';
        return `ssr://${encodedPayload}${suffix}`;
    }

    function rewriteUriName(line, newName) {
        const trimmed = line.trim();
        const scheme = (trimmed.match(/^([a-z0-9+.-]+):\/\//i) || [])[1]?.toLowerCase() || '';

        if (scheme === 'vmess') {
            return rewriteVmessUriName(line, newName);
        }

        if (scheme === 'ssr') {
            return rewriteSsrUriName(line, newName);
        }

        return rewriteQueryName(line, newName) || replaceOrAppendHashName(line, newName);
    }

    function rewriteQXName(line, newName) {
        const encodedName = `"${escapeDoubleQuotedString(newName)}"`;
        const pattern = /((?:^|,)\s*tag\s*=\s*)(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|[^,]+)/i;
        if (pattern.test(line)) {
            return line.replace(pattern, `$1${encodedName}`);
        }
        return `${line}, tag=${encodedName}`;
    }

    function rewriteLoonOrSurgeName(line, newName) {
        return line.replace(/^(\s*)[^=]+?(\s*=.*)$/, `$1${newName}$2`);
    }

    function replaceStructuredNameInLine(line, newName) {
        const pattern = /((["']?)(name|tag|ps|remarks)\2\s*[:=]\s*)(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'|([^,}\]]+))/i;
        const match = line.match(pattern);
        if (!match) {
            return line;
        }

        const quote = match[4] != null ? '"' : match[5] != null ? "'" : '';
        let serializedValue;
        if (quote === '"') {
            serializedValue = `"${escapeDoubleQuotedString(newName)}"`;
        } else if (quote === "'") {
            serializedValue = `'${escapeSingleQuotedString(newName)}'`;
        } else {
            serializedValue = `"${escapeDoubleQuotedString(newName)}"`;
        }

        return line.replace(pattern, `$1${serializedValue}`);
    }

    function renameNodeEntry(entry, newName) {
        if (!entry || !newName) {
            return false;
        }

        if (entry.kind === 'uri') {
            processedLines[entry.start] = rewriteUriName(processedLines[entry.start], newName);
            return true;
        }

        if (entry.kind === 'qx') {
            processedLines[entry.start] = rewriteQXName(processedLines[entry.start], newName);
            return true;
        }

        if (entry.kind === 'loon-surge') {
            processedLines[entry.start] = rewriteLoonOrSurgeName(processedLines[entry.start], newName);
            return true;
        }

        if (['structured-line', 'yaml-block', 'json-block'].includes(entry.kind)) {
            for (let index = entry.start; index < entry.end; index += 1) {
                const replaced = replaceStructuredNameInLine(processedLines[index], newName);
                if (replaced !== processedLines[index]) {
                    processedLines[index] = replaced;
                    return true;
                }
            }
        }

        return false;
    }

    function rerenderEditorView() {
        const scrollX = window.scrollX;
        const scrollY = window.scrollY;
        rebuildNodeState();
        showEditorView();
        requestAnimationFrame(() => {
            window.scrollTo(scrollX, scrollY);
        });
    }

    function getUniqueNodeEntries() {
        const entries = [];
        const seen = new Set();

        nodeEntriesByLine.forEach(entry => {
            if (!entry) {
                return;
            }

            const key = `${entry.start}:${entry.end}`;
            if (seen.has(key)) {
                return;
            }

            seen.add(key);
            entries.push(entry);
        });

        return entries;
    }

    function isStructuredNodeContainerLine(line) {
        const trimmed = String(line || '').trim();
        if (!trimmed) {
            return false;
        }

        const yamlMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*:\s*$/);
        if (yamlMatch) {
            return NODE_CONTAINER_KEYS.has(String(yamlMatch[1] || '').toLowerCase());
        }

        const jsonMatch = trimmed.match(/^["']?([A-Za-z0-9_-]+)["']?\s*:\s*\[\s*,?$/);
        if (jsonMatch) {
            return NODE_CONTAINER_KEYS.has(String(jsonMatch[1] || '').toLowerCase());
        }

        return false;
    }

    function shouldUseSequentialDisplayNumbers(entries) {
        if (!entries.length) {
            return false;
        }

        const coveredLines = new Set();
        entries.forEach(entry => {
            for (let index = entry.start; index < entry.end; index += 1) {
                if (processedLines[index] && processedLines[index].trim()) {
                    coveredLines.add(index);
                }
            }
        });

        for (let index = 0; index < processedLines.length; index += 1) {
            if (coveredLines.has(index)) {
                continue;
            }

            if (isStructuredNodeContainerLine(processedLines[index])) {
                return true;
            }
        }

        return false;
    }

    function selectPaneContents(root) {
        if (!(root instanceof HTMLElement)) {
            return false;
        }

        const selection = window.getSelection();
        if (!selection) {
            return false;
        }

        const range = document.createRange();
        range.selectNodeContents(root);
        selection.removeAllRanges();
        selection.addRange(range);
        return true;
    }

    function selectAllNodeContents() {
        const entries = getUniqueNodeEntries();
        const pane = document.querySelector('.code-content');
        if (!entries.length || !pane) {
            return false;
        }

        clearLineRangeSelection({ preserveNative: true });
        selectPaneContents(pane);
        return true;
    }

    function selectNodeContentByLine(lineIndex) {
        const codeLine = document.querySelector(`.code-line[data-line="${lineIndex}"]`);
        if (!(codeLine instanceof HTMLElement)) {
            return false;
        }

        clearLineRangeSelection({ preserveNative: true });
        return selectPaneContents(codeLine);
    }

    function isEditableTextTarget(element) {
        if (!(element instanceof HTMLElement)) {
            return false;
        }

        if (element.isContentEditable) {
            return true;
        }

        const tagName = element.tagName;
        if (tagName === 'TEXTAREA') {
            return true;
        }

        if (tagName !== 'INPUT') {
            return false;
        }

        const inputType = String(element.getAttribute('type') || 'text').toLowerCase();
        return !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(inputType);
    }

    function clearLineRangeSelection(options = {}) {
        const preserveNative = Boolean(options.preserveNative);
        selectionStart = -1;
        selectionEnd = -1;
        isDraggingLineRange = false;
        document.querySelectorAll('.line-number.selected, .code-line.selected').forEach(element => {
            element.classList.remove('selected');
        });

        if (!preserveNative) {
            const selection = window.getSelection();
            if (selection) {
                selection.removeAllRanges();
            }
        }
    }

    function updateLineRangeSelection() {
        document.querySelectorAll('.line-number.selected, .code-line.selected').forEach(element => {
            element.classList.remove('selected');
        });

        if (selectionStart === -1 || selectionEnd === -1) {
            return;
        }

        const start = Math.min(selectionStart, selectionEnd);
        const end = Math.max(selectionStart, selectionEnd);

        for (let index = start; index <= end; index += 1) {
            document.querySelector(`.line-number[data-node-index="${index}"]`)?.classList.add('selected');
            document.querySelector(`.code-line[data-node-index="${index}"]`)?.classList.add('selected');
        }

        const startLine = document.querySelector(`.code-line[data-node-index="${start}"]`);
        const endLine = document.querySelector(`.code-line[data-node-index="${end}"]`);
        if (!startLine || !endLine) {
            return;
        }

        const range = document.createRange();
        range.setStartBefore(startLine);
        range.setEndAfter(endLine);

        const selection = window.getSelection();
        if (selection) {
            selection.removeAllRanges();
            selection.addRange(range);
        }
    }

    function syncLineHeights() {
        const gutterLines = document.querySelectorAll('.line-number');
        const codeLines = document.querySelectorAll('.code-line');

        codeLines.forEach((codeLine, index) => {
            const gutterLine = gutterLines[index];
            if (gutterLine) {
                gutterLine.style.height = `${codeLine.offsetHeight}px`;
            }
        });
    }

    function measureMaxIntrinsicLabelWidth(nodeStyle) {
        const measureNode = document.createElement('span');
        measureNode.style.position = 'fixed';
        measureNode.style.left = '-99999px';
        measureNode.style.top = '0';
        measureNode.style.visibility = 'hidden';
        measureNode.style.pointerEvents = 'none';
        measureNode.style.whiteSpace = 'nowrap';
        measureNode.style.width = 'max-content';
        measureNode.style.minWidth = 'max-content';
        measureNode.style.maxWidth = 'none';
        measureNode.style.overflow = 'visible';
        measureNode.style.textOverflow = 'clip';
        measureNode.style.fontFamily = nodeStyle.fontFamily;
        measureNode.style.fontSize = nodeStyle.fontSize;
        measureNode.style.fontStyle = nodeStyle.fontStyle;
        measureNode.style.fontWeight = nodeStyle.fontWeight;
        measureNode.style.fontVariant = nodeStyle.fontVariant;
        measureNode.style.fontStretch = nodeStyle.fontStretch;
        measureNode.style.letterSpacing = nodeStyle.letterSpacing;

        document.body.appendChild(measureNode);

        let maxWidth = 0;
        nodeLabels.forEach(label => {
            if (!label) {
                return;
            }
            measureNode.textContent = label;
            maxWidth = Math.max(maxWidth, Math.ceil(measureNode.getBoundingClientRect().width));
        });

        measureNode.remove();
        return maxWidth;
    }

    function measureMaxLabelOverflow(gutter) {
        let maxOverflow = 0;
        gutter.querySelectorAll('.line-node.has-name').forEach(node => {
            maxOverflow = Math.max(maxOverflow, Math.ceil(node.scrollWidth - node.clientWidth));
        });
        return Math.max(maxOverflow, 0);
    }

    function setGutterWidth(gutter, widthPx) {
        const width = `${Math.ceil(widthPx)}px`;
        gutter.style.setProperty('--gutter-width', width);
        gutter.style.width = width;
        gutter.style.flexBasis = width;
        gutter.style.minWidth = width;
        gutter.style.maxWidth = width;
    }

    function applyAdaptiveGutterWidth(options = {}) {
        const allowShrink = Boolean(options.allowShrink);
        const gutter = document.querySelector('.line-numbers');
        const lineNumber = gutter?.querySelector('.line-number');
        const lineNode = gutter?.querySelector('.line-node');
        if (!gutter || !lineNumber || !lineNode) {
            return;
        }

        const rowStyle = window.getComputedStyle(lineNumber);
        const nodeStyle = window.getComputedStyle(lineNode);
        const lineDigits = parseInt(gutter.style.getPropertyValue('--line-digits') || '1', 10);
        const fontSize = parseFloat(nodeStyle.fontSize || '13');
        const estimatedLineIndexWidth = Math.ceil(lineDigits * fontSize * 0.62 + 6);
        const paddingLeft = parseFloat(rowStyle.paddingLeft || '0');
        const paddingRight = parseFloat(rowStyle.paddingRight || '0');
        const minLabelWidth = Math.ceil(parseFloat(nodeStyle.fontSize || '0') * 2.4);
        const labelWidth = Math.max(measureMaxIntrinsicLabelWidth(nodeStyle), minLabelWidth);
        const targetWidth = Math.ceil(Math.max(paddingLeft, estimatedLineIndexWidth + 14) + labelWidth + paddingRight + 6);
        const currentWidth = Math.ceil(gutter.getBoundingClientRect().width);
        const guardedWidth = allowShrink ? targetWidth : Math.max(currentWidth, targetWidth);

        setGutterWidth(gutter, guardedWidth);

        const overflow = measureMaxLabelOverflow(gutter);
        if (overflow > 0) {
            setGutterWidth(gutter, guardedWidth + overflow + 4);
        }
    }

    function flushEditorLayout(options = {}) {
        applyAdaptiveGutterWidth(options);
        syncLineHeights();
    }

    function scheduleEditorLayoutSync(options = {}) {
        if (layoutSyncFrame) {
            cancelAnimationFrame(layoutSyncFrame);
        }
        layoutSyncFrame = requestAnimationFrame(() => {
            layoutSyncFrame = 0;
            flushEditorLayout(options);
        });
    }

    function handleResizeLayoutSync() {
        scheduleEditorLayoutSync({ allowShrink: true });
    }

    function finishRenameSession(lineIndex, input, commit) {
        const normalizedIndex = Number(lineIndex);
        const labelNode = document.querySelector(`.line-number[data-line="${normalizedIndex}"] .line-node`);
        if (!labelNode) {
            activeRenameLine = -1;
            return;
        }

        const entry = nodeEntriesByLine[normalizedIndex];
        const originalLabel = entry?.label || '';
        const nextName = input.value.trim();

        labelNode.classList.remove('editing');
        activeRenameLine = -1;

        if (!commit || !nextName || nextName === originalLabel) {
            labelNode.textContent = originalLabel;
            if (originalLabel) {
                labelNode.classList.add('has-name');
            }
            return;
        }

        if (!renameNodeEntry(entry, nextName)) {
            labelNode.textContent = originalLabel;
            labelNode.classList.add('has-name');
            showEditorToast('当前节点格式暂不支持改名写回');
            return;
        }

        showEditorToast(`已更新节点名称: ${nextName}`);
        rerenderEditorView();
    }

    function commitActiveRenameSession() {
        if (activeRenameLine < 0) {
            return;
        }

        const input = document.querySelector(`.line-number[data-line="${activeRenameLine}"] .line-node-input`);
        if (input instanceof HTMLInputElement) {
            finishRenameSession(activeRenameLine, input, true);
        }
    }

    function startRenameSession(lineIndex) {
        const normalizedIndex = Number(lineIndex);
        if (activeRenameLine === normalizedIndex) {
            return;
        }

        if (activeRenameLine >= 0) {
            commitActiveRenameSession();
        }

        const entry = nodeEntriesByLine[normalizedIndex];
        if (!entry || !entry.label) {
            return;
        }

        const labelNode = document.querySelector(`.line-number[data-line="${normalizedIndex}"] .line-node`);
        if (!(labelNode instanceof HTMLElement)) {
            return;
        }

        activeRenameLine = normalizedIndex;
        labelNode.classList.add('editing');
        labelNode.textContent = '';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'line-node-input';
        input.value = entry.label;
        input.spellcheck = false;
        input.setAttribute('aria-label', '编辑节点名称');

        input.addEventListener('keydown', event => {
            event.stopPropagation();
            if (event.key === 'Enter') {
                event.preventDefault();
                finishRenameSession(normalizedIndex, input, true);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                finishRenameSession(normalizedIndex, input, false);
            }
        });

        input.addEventListener('mousedown', event => {
            event.stopPropagation();
        });

        input.addEventListener('dblclick', event => {
            event.stopPropagation();
        });

        input.addEventListener('blur', () => {
            finishRenameSession(normalizedIndex, input, true);
        });

        labelNode.appendChild(input);
        input.focus();
        input.select();
    }

    function bindLineNumberSelection() {
        document.querySelectorAll('.line-number').forEach(lineNumber => {
            const lineIndex = parseInt(lineNumber.getAttribute('data-line') || '-1', 10);
            const nodeIndex = parseInt(lineNumber.getAttribute('data-node-index') || '-1', 10);

            lineNumber.addEventListener('mousedown', event => {
                activeBulkPane = 'nodes';
                if (event.target instanceof Element && event.target.closest('.line-node-input')) {
                    return;
                }
                if (lineIndex < 0 || nodeIndex < 0) {
                    return;
                }
                if (activeRenameLine >= 0 && activeRenameLine !== lineIndex) {
                    commitActiveRenameSession();
                }
                isDraggingLineRange = true;
                selectionStart = nodeIndex;
                selectionEnd = nodeIndex;
                updateLineRangeSelection();
                event.preventDefault();
            });

            lineNumber.addEventListener('mouseenter', () => {
                if (!isDraggingLineRange || nodeIndex < 0) {
                    return;
                }
                selectionEnd = nodeIndex;
                updateLineRangeSelection();
            });

            const labelNode = lineNumber.querySelector('.line-node.has-name');
            labelNode?.addEventListener('dblclick', event => {
                event.preventDefault();
                event.stopPropagation();
                startRenameSession(lineIndex);
            });
        });
    }

    function showEditorView() {
        clearLineRangeSelection();
        const uniqueEntries = getUniqueNodeEntries();
        const useSequentialDisplayNumbers = shouldUseSequentialDisplayNumbers(uniqueEntries);
        const lineDigits = String(Math.max(useSequentialDisplayNumbers ? uniqueEntries.length : processedLines.length, 1)).length;

        const gutterHTML = uniqueEntries.map((entry, nodeIndex) => {
            const label = entry.label || '';
            const displayLineNumber = useSequentialDisplayNumbers ? nodeIndex + 1 : entry.start + 1;
            const lineNumber = String(displayLineNumber).padStart(lineDigits, ' ');
            const safeLabel = escapeHtml(label);
            const title = label ? ` title="${safeLabel}"` : '';
            const className = label ? 'line-node has-name' : 'line-node';

            return `<div class="line-number" data-line="${entry.start}" data-node-index="${nodeIndex}" data-line-number="${lineNumber}"${title}><span class="${className}">${safeLabel}</span></div>`;
        }).join('');

        const codeHTML = uniqueEntries.map((entry, nodeIndex) => (
            `<div class="code-line" data-line="${entry.start}" data-node-index="${nodeIndex}">${escapeHtml(processedLines.slice(entry.start, entry.end).join('\n'))}</div>`
        )).join('');

        document.body.innerHTML = `
            <div class="decoded-editor">
                <div class="line-numbers" style="--line-digits:${lineDigits};">${gutterHTML}</div>
                <div class="code-content">${codeHTML}</div>
            </div>
        `;

        bindLineNumberSelection();
        document.querySelector('.code-content')?.addEventListener('mousedown', () => {
            activeBulkPane = 'nodes';
        });
        scheduleEditorLayoutSync({ allowShrink: false });
        clearTimeout(delayedLayoutSyncTimer);
        delayedLayoutSyncTimer = window.setTimeout(() => {
            flushEditorLayout({ allowShrink: false });
        }, 260);
        if (document.fonts?.ready) {
            document.fonts.ready.then(() => {
                if (isEditorView) {
                    scheduleEditorLayoutSync({ allowShrink: false });
                }
            });
        }
        window.removeEventListener('resize', handleResizeLayoutSync);
        window.addEventListener('resize', handleResizeLayoutSync);

        addToggleButton();
        isEditorView = true;
        updateButtonState();
    }

    function showOriginal() {
        window.removeEventListener('resize', handleResizeLayoutSync);
        if (layoutSyncFrame) {
            cancelAnimationFrame(layoutSyncFrame);
            layoutSyncFrame = 0;
        }
        clearTimeout(delayedLayoutSyncTimer);
        clearLineRangeSelection();
        document.body.innerHTML = originalHTML;
        addToggleButton();
        isEditorView = false;
        updateButtonState();
    }

    function addToggleButton() {
        const existing = document.getElementById('decoder-toggle-btn');
        if (existing) {
            existing.remove();
        }

        const button = document.createElement('button');
        button.id = 'decoder-toggle-btn';
        button.type = 'button';
        button.addEventListener('click', () => {
            if (isEditorView) {
                showOriginal();
            } else {
                showEditorView();
            }
        });

        document.body.appendChild(button);
        updateButtonState();
    }

    function updateButtonState() {
        const button = document.getElementById('decoder-toggle-btn');
        if (!button) {
            return;
        }

        if (isEditorView) {
            button.textContent = '📄 显示原页面';
            button.classList.remove('showing-original');
        } else {
            button.textContent = isURIMode ? '🔓 显示解码' : '📝 显示编辑器';
            button.classList.add('showing-original');
        }
    }

    document.addEventListener('mousedown', event => {
        const target = event.target;
        if (!(target instanceof Element)) {
            return;
        }

        if (!target.closest('.line-number')) {
            clearLineRangeSelection({ preserveNative: true });
        }
    }, true);

    document.addEventListener('mouseup', () => {
        isDraggingLineRange = false;
    });

    document.addEventListener('keydown', event => {
        if (!isEditorView) {
            return;
        }

        if (!(event.ctrlKey || event.metaKey) || event.altKey) {
            return;
        }

        if (String(event.key || '').toLowerCase() !== 'a') {
            return;
        }

        if (isEditableTextTarget(document.activeElement)) {
            return;
        }

        const handled = selectAllNodeContents();

        if (handled) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, true);

    showEditorView();
})();

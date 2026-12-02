// backend/src/engines/apkBinaryAnalyzer.js
// Enterprise-grade pure-JS APK Static Security & CERT-In / OWASP MASVS v2 Compliance Analyzer
import fs from 'fs';
import path from 'path';
import os from 'os';
import zlib from 'zlib';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { logger } from '../utils/logger.js';

const DANGEROUS_PERMISSIONS = {
    'android.permission.READ_SMS': { severity: 'HIGH', desc: 'Allows reading SMS messages (OTP interception risk).' },
    'android.permission.RECEIVE_SMS': { severity: 'HIGH', desc: 'Allows intercepting incoming SMS messages.' },
    'android.permission.SEND_SMS': { severity: 'HIGH', desc: 'Allows sending SMS messages without user prompt.' },
    'android.permission.READ_CONTACTS': { severity: 'MEDIUM', desc: 'Allows reading user address book contacts.' },
    'android.permission.ACCESS_FINE_LOCATION': { severity: 'MEDIUM', desc: 'Allows precise GPS location tracking.' },
    'android.permission.RECORD_AUDIO': { severity: 'HIGH', desc: 'Allows recording audio from the microphone.' },
    'android.permission.CAMERA': { severity: 'MEDIUM', desc: 'Allows capturing photos and video.' },
    'android.permission.READ_EXTERNAL_STORAGE': { severity: 'MEDIUM', desc: 'Allows reading shared external storage.' },
    'android.permission.WRITE_EXTERNAL_STORAGE': { severity: 'MEDIUM', desc: 'Allows writing to shared external storage.' },
    'android.permission.SYSTEM_ALERT_WINDOW': { severity: 'HIGH', desc: 'Allows drawing overlays over other apps (tapjacking/phishing risk).' },
    'android.permission.REQUEST_INSTALL_PACKAGES': { severity: 'HIGH', desc: 'Allows requesting installation of arbitrary APK packages.' },
    'android.permission.READ_CALL_LOG': { severity: 'HIGH', desc: 'Allows reading call history.' },
    'android.permission.PROCESS_OUTGOING_CALLS': { severity: 'MEDIUM', desc: 'Allows monitoring or redirecting outgoing calls.' },
    'android.permission.GET_ACCOUNTS': { severity: 'LOW', desc: 'Allows enumerating accounts registered on the device.' }
};

const SECRET_PATTERNS = [
    { name: 'AWS Access Key ID', regex: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/g, severity: 'CRITICAL', cvss: 9.1, cwe: 'CWE-798' },
    { name: 'Google Cloud / Firebase API Key', regex: /AIza[0-9A-Za-z\-_]{35}/g, severity: 'HIGH', cvss: 7.5, cwe: 'CWE-798' },
    { name: 'Razorpay Live Key / Secret', regex: /rzp_live_[0-9a-zA-Z]{14,}/g, severity: 'CRITICAL', cvss: 9.1, cwe: 'CWE-798' },
    { name: 'Stripe Live Secret Key', regex: /sk_live_[0-9a-zA-Z]{24}/g, severity: 'CRITICAL', cvss: 9.3, cwe: 'CWE-798' },
    { name: 'RSA / EC Private Key', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g, severity: 'CRITICAL', cvss: 9.8, cwe: 'CWE-321' },
    { name: 'Firebase Realtime Database URL', regex: /https:\/\/[a-zA-Z0-9-]+\.firebaseio\.com/g, severity: 'MEDIUM', cvss: 5.3, cwe: 'CWE-200' },
    { name: 'Hardcoded Bearer / JWT Token', regex: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, severity: 'HIGH', cvss: 7.5, cwe: 'CWE-798' },
    { name: 'Hardcoded Credential Assignment', regex: /(?:api_secret|client_secret|db_password|admin_password|secret_key|paytm_merchant_key)\s*[:=]\s*["'][A-Za-z0-9!@#$%^&*_\-]{8,}["']/gi, severity: 'HIGH', cvss: 7.5, cwe: 'CWE-798' }
];

const CRYPTO_AND_CODE_CHECKS = [
    {
        id: 'weak-ecb-cipher',
        pattern: /AES\/ECB\/|Cipher\.getInstance\(\s*["']AES["']\s*\)|Cipher\.getInstance\(\s*["']DES/i,
        title: 'Weak Symmetric Cryptography (AES-ECB / DES)',
        category: 'SENSITIVE_DATA',
        severity: 'HIGH',
        cvss: 7.4,
        cwe: 'CWE-327',
        owasp: 'M5: Insufficient Cryptography (MASVS-CRYPTO-1)',
        description: 'The APK references ECB block cipher mode or deprecated DES encryption. ECB mode leaks plaintext patterns and is non-compliant with CERT-In & OWASP MASVS cryptographic standards.',
        remediation: 'Use AES-GCM (AES/GCM/NoPadding) or ChaCha20-Poly1305 with a randomly generated IV stored alongside the ciphertext.'
    },
    {
        id: 'weak-hash-md5-sha1',
        pattern: /MessageDigest\.getInstance\(\s*["'](?:MD5|SHA-1|SHA1)["']\s*\)/i,
        title: 'Deprecated Cryptographic Hash Function (MD5 / SHA-1)',
        category: 'SENSITIVE_DATA',
        severity: 'MEDIUM',
        cvss: 5.9,
        cwe: 'CWE-328',
        owasp: 'M5: Insufficient Cryptography (MASVS-CRYPTO-1)',
        description: 'The application uses MD5 or SHA-1 for hashing. Both algorithms are collision-vulnerable and prohibited for integrity or password hashing.',
        remediation: 'Replace MD5/SHA-1 with SHA-256 or SHA-512 for integrity checks, and Argon2id or PBKDF2-HMAC-SHA256 for password derivation.'
    },
    {
        id: 'weak-prng',
        pattern: /Ljava\/util\/Random;|new Random\(/,
        title: 'Insecure Random Number Generator (java.util.Random)',
        category: 'SENSITIVE_DATA',
        severity: 'MEDIUM',
        cvss: 5.3,
        cwe: 'CWE-338',
        owasp: 'M5: Insufficient Cryptography (MASVS-CRYPTO-1)',
        description: 'The binary references java.util.Random, which is a linear congruential PRNG and predictable for tokens, keys, or session identifiers.',
        remediation: 'Use java.security.SecureRandom for all security-sensitive random values, IVs, OTPs, and session tokens.'
    },
    {
        id: 'trust-all-certs',
        pattern: /TrustAllCerts|ALLOW_ALL_HOSTNAME_VERIFIER|NullHostnameVerifier|onReceivedSslError[\s\S]{0,80}proceed\(\)/i,
        title: 'TLS Certificate Validation Bypass (MITM Vulnerability)',
        category: 'SENSITIVE_DATA',
        severity: 'CRITICAL',
        cvss: 9.1,
        cwe: 'CWE-295',
        owasp: 'M3: Insecure Communication (MASVS-NETWORK-1)',
        description: 'The binary contains indicators of custom X509TrustManager or WebView SSL error handlers that accept all certificates or hostnames, enabling Man-in-the-Middle attacks.',
        remediation: 'Remove custom TrustManagers that bypass certificate chain or hostname verification. Implement Android Network Security Configuration with certificate pinning.'
    },
    {
        id: 'webview-js-bridge',
        pattern: /addJavascriptInterface/,
        title: 'WebView JavaScript Bridge Exposure (addJavascriptInterface)',
        category: 'BROKEN_ACCESS',
        severity: 'MEDIUM',
        cvss: 6.1,
        cwe: 'CWE-749',
        owasp: 'M1: Improper Platform Usage (MASVS-PLATFORM-2)',
        description: 'The application exposes native Java/Kotlin methods to WebView JavaScript via addJavascriptInterface. If untrusted content is loaded, this can lead to arbitrary native method invocation.',
        remediation: 'Restrict WebView URLs to trusted HTTPS origins, validate all @JavascriptInterface methods, and disable JavaScript when not strictly required.'
    },
    {
        id: 'webview-file-access',
        pattern: /setAllowFileAccessFromFileURLs|setAllowUniversalAccessFromFileURLs/,
        title: 'Insecure WebView File Access Enabled',
        category: 'BROKEN_ACCESS',
        severity: 'HIGH',
        cvss: 7.1,
        cwe: 'CWE-200',
        owasp: 'M1: Improper Platform Usage (MASVS-PLATFORM-2)',
        description: 'The APK references WebSettings file-URL access APIs, which can allow malicious scripts in a WebView to read local app sandbox files.',
        remediation: 'Explicitly set setAllowFileAccess(false), setAllowFileAccessFromFileURLs(false), and setAllowUniversalAccessFromFileURLs(false).'
    },
    {
        id: 'world-readable-mode',
        pattern: /MODE_WORLD_READABLE|MODE_WORLD_WRITEABLE/,
        title: 'Insecure World-Readable/Writable File Mode',
        category: 'SENSITIVE_DATA',
        severity: 'HIGH',
        cvss: 7.1,
        cwe: 'CWE-732',
        owasp: 'M2: Insecure Data Storage (MASVS-STORAGE-1)',
        description: 'The binary references deprecated MODE_WORLD_READABLE or MODE_WORLD_WRITEABLE flags, allowing any app on the device to read or modify private app files.',
        remediation: 'Always use Context.MODE_PRIVATE and EncryptedSharedPreferences / EncryptedFile from Jetpack Security.'
    },
    {
        id: 'sqlite-rawquery',
        pattern: /rawQuery\(|execSQL\(/,
        title: 'Potential Local SQLite Injection Sink (rawQuery / execSQL)',
        category: 'INJECTION',
        severity: 'LOW',
        cvss: 3.9,
        cwe: 'CWE-89',
        owasp: 'M7: Client Code Quality (MASVS-CODE-4)',
        description: 'The APK uses SQLiteDatabase.rawQuery() or execSQL(). If untrusted Intent extras or user input are concatenated, local SQL injection can occur.',
        remediation: 'Use parameterized selectionArgs in SQLiteDatabase.query() or Room DAO parameterized queries.'
    }
];

const SDK_SIGNATURES = [
    { name: 'okhttp', regex: /okhttp\/(\d+\.\d+\.\d+)/i },
    { name: 'openssl', regex: /OpenSSL\s+(\d+\.\d+\.\d+[a-z]?)/i },
    { name: 'sqlite', regex: /SQLite\s+format\s+3|libsqlite/i },
    { name: 'react-native', regex: /ReactNative|com\.facebook\.react/i },
    { name: 'flutter', regex: /libflutter\.so|io\.flutter/i },
    { name: 'retrofit', regex: /retrofit2\./i },
    { name: 'gson', regex: /com\.google\.gson/i },
    { name: 'firebase', regex: /com\.google\.firebase/i }
];

function readSliceFd(fd, offset, length, fileSize) {
    if (offset < 0 || offset >= fileSize || length <= 0) return Buffer.alloc(0);
    const toRead = Math.min(length, fileSize - offset);
    const buf = Buffer.allocUnsafe(toRead);
    let totalRead = 0;
    while (totalRead < toRead) {
        const n = fs.readSync(fd, buf, totalRead, toRead - totalRead, offset + totalRead);
        if (n === 0) break;
        totalRead += n;
    }
    return totalRead === toRead ? buf : buf.subarray(0, totalRead);
}

async function computeFileHashesStreaming(filePath) {
    return new Promise((resolve, reject) => {
        const md5 = crypto.createHash('md5');
        const sha1 = crypto.createHash('sha1');
        const sha256 = crypto.createHash('sha256');
        const stream = fs.createReadStream(filePath, { highWaterMark: 8 * 1024 * 1024 });
        stream.on('data', (chunk) => {
            md5.update(chunk);
            sha1.update(chunk);
            sha256.update(chunk);
        });
        stream.on('end', () => resolve({
            md5: md5.digest('hex'),
            sha1: sha1.digest('hex'),
            sha256: sha256.digest('hex')
        }));
        stream.on('error', reject);
    });
}

function parseZipEntriesFd(fd, fileSize) {
    const entries = [];
    const tailLen = Math.min(fileSize, 65557);
    const tailStart = fileSize - tailLen;
    const tailBuf = readSliceFd(fd, tailStart, tailLen, fileSize);

    let eocdRel = -1;
    for (let i = tailBuf.length - 22; i >= 0; i--) {
        if (tailBuf[i] === 0x50 && tailBuf[i + 1] === 0x4b && tailBuf[i + 2] === 0x05 && tailBuf[i + 3] === 0x06) {
            eocdRel = i;
            break;
        }
    }
    if (eocdRel === -1) {
        throw new Error('Invalid APK/ZIP archive: End of Central Directory record not found.');
    }

    let totalEntries = tailBuf.readUInt16LE(eocdRel + 10);
    let cdSize = tailBuf.readUInt32LE(eocdRel + 12);
    let cdOffset = tailBuf.readUInt32LE(eocdRel + 16);

    // ZIP64 support for >4GB archives
    if (cdOffset === 0xffffffff || totalEntries === 0xffff) {
        const locRel = eocdRel - 20;
        if (locRel >= 0 && tailBuf.readUInt32LE(locRel) === 0x07064b50) {
            const z64EocdOffset = Number(tailBuf.readBigUInt64LE(locRel + 8));
            const z64Buf = readSliceFd(fd, z64EocdOffset, 56, fileSize);
            if (z64Buf.length >= 56 && z64Buf.readUInt32LE(0) === 0x06064b50) {
                totalEntries = Number(z64Buf.readBigUInt64LE(32));
                cdSize = Number(z64Buf.readBigUInt64LE(40));
                cdOffset = Number(z64Buf.readBigUInt64LE(48));
            }
        }
    }

    const cdBuf = readSliceFd(fd, cdOffset, Math.min(cdSize || 32 * 1024 * 1024, 64 * 1024 * 1024), fileSize);
    let offset = 0;
    for (let i = 0; i < totalEntries && offset + 46 <= cdBuf.length; i++) {
        if (cdBuf.readUInt32LE(offset) !== 0x02014b50) break;

        const compressionMethod = cdBuf.readUInt16LE(offset + 10);
        let compressedSize = cdBuf.readUInt32LE(offset + 20);
        let uncompressedSize = cdBuf.readUInt32LE(offset + 24);
        const fileNameLen = cdBuf.readUInt16LE(offset + 28);
        const extraLen = cdBuf.readUInt16LE(offset + 30);
        const commentLen = cdBuf.readUInt16LE(offset + 32);
        let localHeaderOffset = cdBuf.readUInt32LE(offset + 42);

        const name = cdBuf.toString('utf8', offset + 46, offset + 46 + fileNameLen);

        // Parse ZIP64 extra field if any 32-bit field is 0xFFFFFFFF
        if (extraLen > 0 && (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff)) {
            let exPos = offset + 46 + fileNameLen;
            const exEnd = exPos + extraLen;
            while (exPos + 4 <= exEnd && exEnd <= cdBuf.length) {
                const headerId = cdBuf.readUInt16LE(exPos);
                const dataSize = cdBuf.readUInt16LE(exPos + 2);
                if (headerId === 0x0001) {
                    let p = exPos + 4;
                    if (uncompressedSize === 0xffffffff && p + 8 <= exEnd) { uncompressedSize = Number(cdBuf.readBigUInt64LE(p)); p += 8; }
                    if (compressedSize === 0xffffffff && p + 8 <= exEnd) { compressedSize = Number(cdBuf.readBigUInt64LE(p)); p += 8; }
                    if (localHeaderOffset === 0xffffffff && p + 8 <= exEnd) { localHeaderOffset = Number(cdBuf.readBigUInt64LE(p)); }
                    break;
                }
                exPos += 4 + dataSize;
            }
        }

        entries.push({ name, compressionMethod, compressedSize, uncompressedSize, localHeaderOffset });
        offset += 46 + fileNameLen + extraLen + commentLen;
    }
    return { entries, cdOffset };
}

function readZipEntryBufferFd(fd, fileSize, entry) {
    if (entry.compressedSize > 50 * 1024 * 1024) return null; // Skip huge media/asset blobs
    const lhBuf = readSliceFd(fd, entry.localHeaderOffset, 30, fileSize);
    if (lhBuf.length < 30 || lhBuf.readUInt32LE(0) !== 0x04034b50) {
        return null;
    }
    const fnLen = lhBuf.readUInt16LE(26);
    const exLen = lhBuf.readUInt16LE(28);
    const dataStart = entry.localHeaderOffset + 30 + fnLen + exLen;
    const compressedSlice = readSliceFd(fd, dataStart, entry.compressedSize, fileSize);

    if (entry.compressionMethod === 0) return compressedSlice;
    if (entry.compressionMethod === 8) return zlib.inflateRawSync(compressedSlice);
    return null;
}

function parseAXML(buf) {
    if (!buf || buf.length < 8) return null;
    const head = buf.subarray(0, 5).toString('utf8');
    if (head.startsWith('<?xml') || head.startsWith('<mani') || head.startsWith('<netw')) {
        return { isPlainXml: true, raw: buf.toString('utf8') };
    }

    const magic = buf.readUInt16LE(0);
    if (magic !== 0x0003) return null;

    let offset = buf.readUInt16LE(2);
    const strings = [];
    const elements = [];

    while (offset + 8 <= buf.length) {
        const chunkType = buf.readUInt16LE(offset);
        const headerSize = buf.readUInt16LE(offset + 2);
        const chunkSize = buf.readUInt32LE(offset + 4);
        if (chunkSize < 8 || offset + chunkSize > buf.length) break;

        if (chunkType === 0x0001) {
            const stringCount = buf.readUInt32LE(offset + 8);
            const flags = buf.readUInt32LE(offset + 16);
            const isUtf8 = (flags & (1 << 8)) !== 0;
            const stringsStart = buf.readUInt32LE(offset + 20);

            for (let i = 0; i < stringCount; i++) {
                const strOffsetRel = buf.readUInt32LE(offset + headerSize + i * 4);
                let pos = offset + stringsStart + strOffsetRel;
                if (pos >= offset + chunkSize) {
                    strings.push('');
                    continue;
                }
                if (isUtf8) {
                    let cLen = buf[pos++];
                    if (cLen & 0x80) pos++;
                    let bLen = buf[pos++];
                    if (bLen & 0x80) bLen = ((bLen & 0x7f) << 8) | buf[pos++];
                    strings.push(buf.toString('utf8', pos, Math.min(pos + bLen, offset + chunkSize)));
                } else {
                    let cLen = buf.readUInt16LE(pos);
                    pos += 2;
                    if (cLen & 0x8000) {
                        cLen = ((cLen & 0x7fff) << 16) | buf.readUInt16LE(pos);
                        pos += 2;
                    }
                    strings.push(buf.toString('utf16le', pos, Math.min(pos + cLen * 2, offset + chunkSize)));
                }
            }
        } else if (chunkType === 0x0102) {
            const nameIdx = buf.readInt32LE(offset + 20);
            const attrCount = buf.readUInt16LE(offset + 28);
            const tagName = strings[nameIdx] || '';
            const attrs = {};
            let attrPos = offset + 36;
            for (let a = 0; a < attrCount && attrPos + 20 <= offset + chunkSize; a++) {
                const attrNameIdx = buf.readInt32LE(attrPos + 4);
                const rawValIdx = buf.readInt32LE(attrPos + 8);
                const valType = buf[attrPos + 15];
                const valData = buf.readInt32LE(attrPos + 16);
                const attrName = strings[attrNameIdx] || '';

                let val = null;
                if (rawValIdx >= 0 && rawValIdx < strings.length) {
                    val = strings[rawValIdx];
                } else if (valType === 0x03 && valData >= 0 && valData < strings.length) {
                    val = strings[valData];
                } else if (valType === 0x12) {
                    val = valData !== 0 ? 'true' : 'false';
                } else if (valType === 0x10 || valType === 0x11) {
                    val = String(valData);
                } else if (valType === 0x01) {
                    val = `@res/0x${(valData >>> 0).toString(16)}`;
                }
                if (attrName) attrs[attrName] = val;
                attrPos += 20;
            }
            elements.push({ tag: tagName, attrs });
        }

        offset += chunkSize;
    }

    return { isPlainXml: false, elements, strings };
}

function extractX509FromPkcs7(derBuffer) {
    if (!derBuffer || derBuffer.length < 32) return null;
    const tmpFile = path.join(os.tmpdir(), `secora-cert-${Date.now()}-${Math.random().toString(36).slice(2)}.der`);
    try {
        fs.writeFileSync(tmpFile, derBuffer);
        const pemOut = execFileSync('openssl', ['pkcs7', '-inform', 'DER', '-in', tmpFile, '-print_certs'], {
            timeout: 5000,
            encoding: 'utf8'
        });
        const match = pemOut.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/);
        if (!match) return null;
        const cert = new crypto.X509Certificate(match[0]);
        const validToDate = new Date(cert.validTo);
        return {
            subject: cert.subject.replace(/\n/g, ', '),
            issuer: cert.issuer.replace(/\n/g, ', '),
            validFrom: cert.validFrom,
            validTo: cert.validTo,
            expired: validToDate.getTime() < Date.now(),
            selfSigned: cert.subject === cert.issuer,
            isDebugCert: /Android Debug/i.test(cert.subject) || /Android Debug/i.test(cert.issuer),
            keySize: cert.publicKey?.asymmetricKeyDetails?.modulusLength || null,
            fingerprint256: cert.fingerprint256
        };
    } catch {
        return null;
    } finally {
        if (fs.existsSync(tmpFile)) {
            try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
        }
    }
}

function inspectElfBinary(buf, fileName) {
    if (!buf || buf.length < 52) return null;
    if (buf[0] !== 0x7f || buf[1] !== 0x45 || buf[2] !== 0x4c || buf[3] !== 0x46) return null;

    const is64 = buf[4] === 2;
    if (buf[5] !== 1) return null;

    const eType = buf.readUInt16LE(16);
    const hasPIE = eType === 3;

    const phOff = is64 ? Number(buf.readBigUInt64LE(32)) : buf.readUInt32LE(28);
    const phEntSize = is64 ? buf.readUInt16LE(54) : buf.readUInt16LE(42);
    const phNum = is64 ? buf.readUInt16LE(56) : buf.readUInt16LE(44);

    let hasNX = false;
    let hasExecutableStack = false;
    let hasRELRO = false;
    let dynOff = 0;
    let dynSize = 0;

    for (let i = 0; i < phNum; i++) {
        const off = phOff + i * phEntSize;
        if (off + phEntSize > buf.length) break;
        const pType = buf.readUInt32LE(off);
        const pFlags = is64 ? buf.readUInt32LE(off + 4) : buf.readUInt32LE(off + 24);

        if (pType === 0x6474e551) {
            if ((pFlags & 1) === 0) hasNX = true;
            else hasExecutableStack = true;
        } else if (pType === 0x6474e552) {
            hasRELRO = true;
        } else if (pType === 2) {
            dynOff = is64 ? Number(buf.readBigUInt64LE(off + 8)) : buf.readUInt32LE(off + 4);
            dynSize = is64 ? Number(buf.readBigUInt64LE(off + 32)) : buf.readUInt32LE(off + 16);
        }
    }

    let hasFullRELRO = false;
    if (hasRELRO && dynOff > 0 && dynOff + dynSize <= buf.length) {
        const step = is64 ? 16 : 8;
        for (let d = dynOff; d + step <= dynOff + dynSize; d += step) {
            const tag = is64 ? Number(buf.readBigInt64LE(d)) : buf.readInt32LE(d);
            const val = is64 ? Number(buf.readBigUInt64LE(d + 8)) : buf.readUInt32LE(d + 4);
            if (tag === 0) break;
            if (tag === 24 || (tag === 30 && (val & 0x8) !== 0)) {
                hasFullRELRO = true;
                break;
            }
        }
    }

    const hasCanary = buf.includes(Buffer.from('__stack_chk_fail'));
    const hasFortify = buf.includes(Buffer.from('__memcpy_chk')) || buf.includes(Buffer.from('__strcpy_chk'));

    return {
        fileName,
        arch: is64 ? '64-bit' : '32-bit',
        hasPIE,
        hasNX,
        hasExecutableStack,
        hasRELRO,
        hasFullRELRO,
        hasCanary,
        hasFortify
    };
}

export async function analyzeAPK(apkPath, options = {}) {
    const onProgress = options.onProgress || (async () => {});
    const stat = fs.statSync(apkPath);
    const fileSize = stat.size;

    await onProgress(15, 'Streaming Cryptographic Hashing (MD5/SHA-1/SHA-256) & APK/ZIP64 Inspection');

    const hashes = await computeFileHashesStreaming(apkPath);
    const fd = fs.openSync(apkPath, 'r');

    try {
    const findings = [];
    const { entries, cdOffset } = parseZipEntriesFd(fd, fileSize);

    const v1CertEntries = entries.filter(e => /^META-INF\/.*\.(RSA|DSA|EC)$/i.test(e.name));
    const sigCheckSlice = readSliceFd(fd, Math.max(0, cdOffset - 24), 24, fileSize);
    const hasV2SigBlock = sigCheckSlice.includes(Buffer.from('APK Sig Block 42'));
    let x509Cert = null;
    if (v1CertEntries.length > 0) {
        try {
            const certBuf = readZipEntryBufferFd(fd, fileSize, v1CertEntries[0]);
            x509Cert = extractX509FromPkcs7(certBuf);
        } catch { /* ignore */ }
    }

    const signing = {
        v1Signed: v1CertEntries.length > 0,
        v2OrV3Signed: hasV2SigBlock,
        certFiles: v1CertEntries.map(e => e.name),
        certificate: x509Cert
    };

    if (!signing.v1Signed && !signing.v2OrV3Signed) {
        findings.push({
            title: 'Unsigned APK Package (No Digital Signature)',
            category: 'SECURITY_MISCONFIG',
            severity: 'CRITICAL',
            cvss: 9.0,
            cwe: 'CWE-345',
            owasp: 'M7: Client Code Quality (MASVS-CODE-1)',
            description: 'The APK does not contain a valid v1 (JAR) or v2/v3 APK Signature Block. Unsigned packages can be tampered with undetected.',
            remediation: 'Sign all release builds using apksigner with a production keystore using APK Signature Scheme v2/v3.'
        });
    } else if (signing.v1Signed && !signing.v2OrV3Signed) {
        findings.push({
            title: 'APK Uses Legacy v1 Signature Only (Janus Vulnerability Risk)',
            category: 'SECURITY_MISCONFIG',
            severity: 'MEDIUM',
            cvss: 5.9,
            cwe: 'CWE-347',
            owasp: 'M7: Client Code Quality (MASVS-CODE-1)',
            description: 'The APK is signed only with legacy JAR v1 signing and lacks APK Signature Scheme v2/v3, exposing older Android devices to Janus-style tampering.',
            remediation: 'Enable APK Signature Scheme v2 and v3 in Gradle signingConfigs (v2SigningEnabled true).'
        });
    }

    if (x509Cert) {
        if (x509Cert.isDebugCert) {
            findings.push({
                title: 'APK Signed with Android Debug Certificate',
                category: 'SECURITY_MISCONFIG',
                severity: 'HIGH',
                cvss: 7.4,
                cwe: 'CWE-295',
                owasp: 'M7: Client Code Quality (MASVS-CODE-1)',
                description: 'The signing certificate belongs to "Android Debug". Debug-signed builds must never be distributed in production or submitted to CERT-In audits.',
                remediation: 'Generate a dedicated production release keystore and sign the APK with it.',
                evidence: [{ type: 'LOG', title: 'X.509 Signing Certificate', content: `Subject: ${x509Cert.subject}\nIssuer: ${x509Cert.issuer}` }]
            });
        }
        if (x509Cert.expired) {
            findings.push({
                title: 'APK Signing Certificate Has Expired',
                category: 'SECURITY_MISCONFIG',
                severity: 'MEDIUM',
                cvss: 5.0,
                cwe: 'CWE-298',
                owasp: 'M7: Client Code Quality (MASVS-CODE-1)',
                description: `The APK signing certificate expired on ${x509Cert.validTo}.`,
                remediation: 'Re-sign the application with a valid, non-expired production signing certificate.'
            });
        }
        if (x509Cert.keySize && x509Cert.keySize < 2048) {
            findings.push({
                title: `Weak Signing Key Size (${x509Cert.keySize}-bit RSA)`,
                category: 'SENSITIVE_DATA',
                severity: 'MEDIUM',
                cvss: 5.3,
                cwe: 'CWE-326',
                owasp: 'M5: Insufficient Cryptography (MASVS-CRYPTO-2)',
                description: `The APK signing certificate uses a ${x509Cert.keySize}-bit key, below the 2048-bit minimum standard.`,
                remediation: 'Use at least RSA 2048-bit or ECDSA P-256 for code-signing certificates.'
            });
        }
    }

    await onProgress(40, 'Parsing AndroidManifest.xml, Network Config & StrandHogg Exposure');

    const manifestEntry = entries.find(e => e.name === 'AndroidManifest.xml');
    const manifestMeta = {
        packageName: 'Unknown',
        versionName: 'Unknown',
        versionCode: 'Unknown',
        minSdkVersion: null,
        targetSdkVersion: null,
        debuggable: false,
        allowBackup: false,
        usesCleartextTraffic: false,
        hasNetworkSecurityConfig: false,
        networkConfigUserCaTrusted: false,
        networkConfigHasPinning: false,
        permissions: [],
        dangerousPermissions: [],
        exportedComponents: [],
        strandHoggRisks: []
    };

    if (manifestEntry) {
        const manifestBuf = readZipEntryBufferFd(fd, fileSize, manifestEntry);
        const parsed = parseAXML(manifestBuf);

        if (parsed && !parsed.isPlainXml) {
            for (const el of parsed.elements) {
                const a = el.attrs;
                if (el.tag === 'manifest') {
                    manifestMeta.packageName = a.package || manifestMeta.packageName;
                    manifestMeta.versionName = a.versionName || manifestMeta.versionName;
                    manifestMeta.versionCode = a.versionCode || manifestMeta.versionCode;
                } else if (el.tag === 'uses-sdk') {
                    manifestMeta.minSdkVersion = a.minSdkVersion ? parseInt(a.minSdkVersion, 10) : null;
                    manifestMeta.targetSdkVersion = a.targetSdkVersion ? parseInt(a.targetSdkVersion, 10) : null;
                } else if (el.tag === 'uses-permission') {
                    const perm = a.name;
                    if (perm) {
                        manifestMeta.permissions.push(perm);
                        if (DANGEROUS_PERMISSIONS[perm]) {
                            manifestMeta.dangerousPermissions.push({ name: perm, ...DANGEROUS_PERMISSIONS[perm] });
                        }
                    }
                } else if (el.tag === 'application') {
                    manifestMeta.debuggable = a.debuggable === 'true';
                    manifestMeta.allowBackup = a.allowBackup === 'true';
                    manifestMeta.usesCleartextTraffic = a.usesCleartextTraffic === 'true';
                    manifestMeta.hasNetworkSecurityConfig = Boolean(a.networkSecurityConfig);
                } else if (['activity', 'service', 'receiver', 'provider'].includes(el.tag)) {
                    const compName = a.name || '(unnamed)';
                    const exported = a.exported === 'true';
                    const hasPermission = Boolean(a.permission || a.readPermission || a.writePermission);
                    if (exported && !hasPermission) {
                        manifestMeta.exportedComponents.push({ type: el.tag, name: compName });
                    }
                    if (el.tag === 'activity' && (a.launchMode === '2' || a.launchMode === 'singleTask') && a.taskAffinity !== '') {
                        manifestMeta.strandHoggRisks.push(compName);
                    }
                }
            }
        }
    }

    const netSecEntry = entries.find(e => /res\/xml\/network_security_config.*\.xml$/i.test(e.name));
    if (netSecEntry) {
        try {
            const nscBuf = readZipEntryBufferFd(fd, fileSize, netSecEntry);
            const nscParsed = parseAXML(nscBuf);
            const nscStrings = nscParsed?.isPlainXml
                ? nscParsed.raw
                : (nscParsed?.strings || []).join(' ') + ' ' + JSON.stringify(nscParsed?.elements || []);
            if (/user/i.test(nscStrings) && /certificates/i.test(nscStrings)) {
                manifestMeta.networkConfigUserCaTrusted = true;
                findings.push({
                    title: 'Network Security Config Trusts User-Installed CAs',
                    category: 'SENSITIVE_DATA',
                    severity: 'MEDIUM',
                    cvss: 5.9,
                    cwe: 'CWE-295',
                    owasp: 'M3: Insecure Communication (MASVS-NETWORK-2)',
                    description: 'network_security_config.xml permits user-installed CA certificates (<certificates src="user"/>), allowing proxy/MITM interception on non-rooted devices.',
                    remediation: 'Restrict trust-anchors to <certificates src="system"/> in release builds and implement <pin-set> certificate pinning.'
                });
            }
            if (/pin-set/i.test(nscStrings)) {
                manifestMeta.networkConfigHasPinning = true;
            }
        } catch { /* ignore */ }
    }

    if (manifestMeta.debuggable) {
        findings.push({
            title: 'Application Compiled in Debuggable Mode (android:debuggable="true")',
            category: 'SECURITY_MISCONFIG',
            severity: 'HIGH',
            cvss: 7.8,
            cwe: 'CWE-489',
            owasp: 'M7: Client Code Quality (MASVS-RESILIENCE-2)',
            description: 'The APK has android:debuggable="true" enabled. Attackers can attach debuggers, inspect memory, and bypass runtime controls.',
            remediation: 'Ensure android:debuggable="false" in release builds via Gradle buildTypes.',
            evidence: [{ type: 'CODE_SNIPPET', title: 'AndroidManifest.xml', content: `<application android:debuggable="true" package="${manifestMeta.packageName}" />` }]
        });
    }

    if (manifestMeta.allowBackup) {
        findings.push({
            title: 'Insecure ADB Backup Enabled (android:allowBackup="true")',
            category: 'SENSITIVE_DATA',
            severity: 'MEDIUM',
            cvss: 5.3,
            cwe: 'CWE-530',
            owasp: 'M2: Insecure Data Storage (MASVS-STORAGE-2)',
            description: 'android:allowBackup="true" allows extraction of application private data, SharedPreferences, and SQLite databases via ADB.',
            remediation: 'Set android:allowBackup="false" in AndroidManifest.xml and configure dataExtractionRules for Android 12+.',
            evidence: [{ type: 'CODE_SNIPPET', title: 'AndroidManifest.xml', content: `<application android:allowBackup="true" package="${manifestMeta.packageName}" />` }]
        });
    }

    if (manifestMeta.usesCleartextTraffic) {
        findings.push({
            title: 'Cleartext HTTP Traffic Explicitly Permitted (usesCleartextTraffic="true")',
            category: 'SENSITIVE_DATA',
            severity: 'HIGH',
            cvss: 7.4,
            cwe: 'CWE-319',
            owasp: 'M3: Insecure Communication (MASVS-NETWORK-1)',
            description: 'The application explicitly permits unencrypted HTTP traffic, exposing API tokens, credentials, and PII to network interception.',
            remediation: 'Set android:usesCleartextTraffic="false" and enforce HTTPS via network_security_config.xml.',
            evidence: [{ type: 'CODE_SNIPPET', title: 'AndroidManifest.xml', content: `<application android:usesCleartextTraffic="true" />` }]
        });
    }

    if (manifestMeta.strandHoggRisks.length > 0) {
        findings.push({
            title: `Potential Task Hijacking / StrandHogg Risk (${manifestMeta.strandHoggRisks.length} Activities)`,
            category: 'BROKEN_ACCESS',
            severity: 'MEDIUM',
            cvss: 5.4,
            cwe: 'CWE-1021',
            owasp: 'M1: Improper Platform Usage (MASVS-PLATFORM-1)',
            description: 'Activities using singleTask launchMode without clearing taskAffinity ("") can be vulnerable to task reparenting / StrandHogg phishing overlays.',
            remediation: 'Set android:taskAffinity="" on the <application> or affected <activity> elements.',
            evidence: [{ type: 'CODE_SNIPPET', title: 'Affected Activities', content: manifestMeta.strandHoggRisks.join('\n') }]
        });
    }

    if (manifestMeta.targetSdkVersion && manifestMeta.targetSdkVersion < 31) {
        findings.push({
            title: `Outdated Target SDK Version (API ${manifestMeta.targetSdkVersion})`,
            category: 'SECURITY_MISCONFIG',
            severity: 'MEDIUM',
            cvss: 4.8,
            cwe: 'CWE-1104',
            owasp: 'M1: Improper Platform Usage (MASVS-PLATFORM-1)',
            description: `targetSdkVersion is ${manifestMeta.targetSdkVersion}, missing modern Android OS security hardening.`,
            remediation: 'Upgrade targetSdkVersion to API 34+ in build.gradle.'
        });
    }

    if (manifestMeta.exportedComponents.length > 0) {
        findings.push({
            title: `Exported Android Components Without Permission Guard (${manifestMeta.exportedComponents.length})`,
            category: 'BROKEN_ACCESS',
            severity: 'MEDIUM',
            cvss: 5.5,
            cwe: 'CWE-926',
            owasp: 'M1: Improper Platform Usage (MASVS-PLATFORM-1)',
            description: `${manifestMeta.exportedComponents.length} component(s) are marked android:exported="true" without a protecting android:permission attribute.`,
            remediation: 'Set android:exported="false" on internal components, or require signature-level permissions.',
            evidence: [{ type: 'CODE_SNIPPET', title: 'Unprotected Exported Components', content: manifestMeta.exportedComponents.slice(0, 10).map(c => `[${c.type}] ${c.name}`).join('\n') }]
        });
    }

    if (manifestMeta.dangerousPermissions.length > 0) {
        const hasHigh = manifestMeta.dangerousPermissions.some(p => p.severity === 'HIGH');
        findings.push({
            title: `High-Risk / Dangerous Android Permissions Requested (${manifestMeta.dangerousPermissions.length})`,
            category: 'INFORMATION_DISCLOSURE',
            severity: hasHigh ? 'MEDIUM' : 'LOW',
            cvss: hasHigh ? 4.9 : 3.1,
            cwe: 'CWE-250',
            owasp: 'M1: Improper Platform Usage (MASVS-PLATFORM-1)',
            description: `The APK requests ${manifestMeta.dangerousPermissions.length} dangerous permission(s).`,
            remediation: 'Audit each dangerous permission and remove any not strictly required.',
            evidence: [{ type: 'LOG', title: 'Requested Dangerous Permissions', content: manifestMeta.dangerousPermissions.map(p => `${p.name} (${p.severity}) — ${p.desc}`).join('\n') }]
        });
    }

    await onProgress(70, 'Deep DEX String, Secret, SBOM & Native ELF (.so) Audit');

    const soEntries = entries.filter(e => e.name.startsWith('lib/') && e.name.endsWith('.so')).slice(0, 20);
    const nativeLibs = [];
    const unprotectedLibs = [];
    const sbomComponents = new Map();

    for (const so of soEntries) {
        const baseLib = path.basename(so.name, '.so').replace(/^lib/, '');
        if (!sbomComponents.has(baseLib)) sbomComponents.set(baseLib, { name: baseLib, source: so.name, version: null });
        try {
            const soBuf = readZipEntryBufferFd(fd, fileSize, so);
            const elf = inspectElfBinary(soBuf, so.name);
            if (elf) {
                nativeLibs.push(elf);
                if (!elf.hasNX || elf.hasExecutableStack || !elf.hasPIE || !elf.hasRELRO) {
                    unprotectedLibs.push(elf);
                }
            }
        } catch { /* ignore */ }
    }

    if (unprotectedLibs.length > 0) {
        findings.push({
            title: `Native Shared Libraries Missing Memory Protections (${unprotectedLibs.length})`,
            category: 'SECURITY_MISCONFIG',
            severity: 'MEDIUM',
            cvss: 5.8,
            cwe: 'CWE-119',
            owasp: 'M7: Client Code Quality (MASVS-CODE-4)',
            description: 'One or more native C/C++ (.so) libraries lack ELF binary protections (NX stack, PIE, Full RELRO, or Stack Canary).',
            remediation: 'Compile NDK libraries with -fPIE -pie, -fstack-protector-strong, -D_FORTIFY_SOURCE=2, and -Wl,-z,relro,-z,now.',
            evidence: [{
                type: 'LOG',
                title: 'ELF Mitigation Matrix',
                content: unprotectedLibs.slice(0, 10).map(l => `${l.fileName} [${l.arch}]: NX=${l.hasNX}, PIE=${l.hasPIE}, FullRELRO=${l.hasFullRELRO}, Canary=${l.hasCanary}, Fortify=${l.hasFortify}`).join('\n')
            }]
        });
    }

    const inspectableEntries = entries.filter(e =>
        /^classes\d*\.dex$/i.test(e.name) ||
        e.name.endsWith('.xml') ||
        e.name.endsWith('.json') ||
        e.name.endsWith('.properties')
    ).filter(e => e.name !== 'AndroidManifest.xml' && e.uncompressedSize < 25 * 1024 * 1024);

    const foundSecrets = new Set();
    const foundCrypto = new Set();
    const cleartextUrls = new Set();

    for (const entry of inspectableEntries.slice(0, 80)) {
        try {
            const buf = readZipEntryBufferFd(fd, fileSize, entry);
            if (!buf) continue;
            const text = buf.toString('latin1');

            for (const sdk of SDK_SIGNATURES) {
                const m = text.match(sdk.regex);
                if (m && !sbomComponents.has(sdk.name)) {
                    sbomComponents.set(sdk.name, { name: sdk.name, version: m[1] || null, source: entry.name });
                }
            }

            for (const sp of SECRET_PATTERNS) {
                sp.regex.lastIndex = 0;
                const match = sp.regex.exec(text);
                if (match && !foundSecrets.has(`${sp.name}:${match[0].slice(0, 12)}`)) {
                    foundSecrets.add(`${sp.name}:${match[0].slice(0, 12)}`);
                    const raw = match[0];
                    const redacted = raw.length > 10 ? `${raw.slice(0, 5)}${'*'.repeat(Math.min(12, raw.length - 9))}${raw.slice(-4)}` : '****';
                    findings.push({
                        title: `Hardcoded ${sp.name} Detected`,
                        category: 'SENSITIVE_DATA',
                        severity: sp.severity,
                        cvss: sp.cvss,
                        cwe: sp.cwe,
                        owasp: 'M9: Reverse Engineering / Insecure Storage (MASVS-STORAGE-1)',
                        description: `A hardcoded ${sp.name} was discovered embedded in ${entry.name}. Embedded credentials can be extracted by decompiling the APK.`,
                        remediation: 'Remove hardcoded secrets from client binaries and fetch short-lived tokens dynamically from an authenticated backend.',
                        evidence: [{ type: 'CODE_SNIPPET', title: `File: ${entry.name}`, content: `Matched Pattern: ${sp.name}\nRedacted Value: ${redacted}` }]
                    });
                }
            }

            for (const chk of CRYPTO_AND_CODE_CHECKS) {
                if (!foundCrypto.has(chk.id) && chk.pattern.test(text)) {
                    foundCrypto.add(chk.id);
                    findings.push({
                        title: chk.title,
                        category: chk.category,
                        severity: chk.severity,
                        cvss: chk.cvss,
                        cwe: chk.cwe,
                        owasp: chk.owasp,
                        description: chk.description,
                        remediation: chk.remediation,
                        evidence: [{ type: 'CODE_SNIPPET', title: `Detected in ${entry.name}`, content: `Signature matched in binary artifact: ${entry.name}` }]
                    });
                }
            }

            const httpMatches = text.match(/http:\/\/(?!schemas\.android\.com|www\.w3\.org|ns\.adobe\.com|localhost|127\.0\.0\.1|logback\.qos\.ch|www\.slf4j\.org|www\.apache\.org|apache\.org|www\.gnu\.org|opensource\.org|creativecommons\.org|xmlpull\.org|example\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[a-zA-Z0-9._~:/?#[\]@!$&'()*+,;=-]*)?/g);
            if (httpMatches) {
                for (const u of httpMatches.slice(0, 5)) cleartextUrls.add(u);
            }
        } catch { /* skip */ }
    }

    if (cleartextUrls.size > 0) {
        findings.push({
            title: `Hardcoded Cleartext HTTP Endpoints (${cleartextUrls.size} detected)`,
            category: 'INFORMATION_DISCLOSURE',
            severity: 'LOW',
            cvss: 3.7,
            cwe: 'CWE-319',
            owasp: 'M3: Insecure Communication (MASVS-NETWORK-1)',
            description: 'The binary contains embedded unencrypted http:// URLs.',
            remediation: 'Migrate all external endpoints to HTTPS (TLS 1.2+).',
            evidence: [{ type: 'LOG', title: 'Discovered HTTP URLs (Sample)', content: Array.from(cleartextUrls).slice(0, 15).join('\n') }]
        });
    }

    logger.info(`[APKAnalyzer] Completed analysis of ${manifestMeta.packageName}: ${findings.length} findings`);

    return {
        fileType: 'APK',
        fileSize,
        hashes,
        sbomComponents: Array.from(sbomComponents.values()),
        metadata: {
            packageName: manifestMeta.packageName,
            versionName: manifestMeta.versionName,
            versionCode: manifestMeta.versionCode,
            minSdkVersion: manifestMeta.minSdkVersion,
            targetSdkVersion: manifestMeta.targetSdkVersion,
            totalFilesInArchive: entries.length,
            signing,
            posture: {
                debuggable: manifestMeta.debuggable,
                allowBackup: manifestMeta.allowBackup,
                usesCleartextTraffic: manifestMeta.usesCleartextTraffic,
                hasNetworkSecurityConfig: manifestMeta.hasNetworkSecurityConfig,
                networkConfigUserCaTrusted: manifestMeta.networkConfigUserCaTrusted,
                networkConfigHasPinning: manifestMeta.networkConfigHasPinning,
                v1Signed: signing.v1Signed,
                v2OrV3Signed: signing.v2OrV3Signed,
                exportedComponentsCount: manifestMeta.exportedComponents.length,
                dangerousPermissionsCount: manifestMeta.dangerousPermissions.length,
                nativeLibsCount: nativeLibs.length
            },
            nativeLibs: nativeLibs.slice(0, 15),
            permissionsCount: manifestMeta.permissions.length
        },
        findings: findings.map(f => ({
            ...f,
            detectedBy: 'secora-apk-enterprise-engine',
            confidence: 95,
            references: ['https://mas.owasp.org/MASVS/', 'https://www.cert-in.org.in/']
        }))
    };
    } finally {
        fs.closeSync(fd);
    }
}

export default { analyzeAPK };

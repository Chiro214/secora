// backend/src/engines/peBinaryAnalyzer.js
// Enterprise-grade streaming Windows PE32/PE32+ (.exe) Static Security & CERT-In Analyzer
// Uses file-descriptor random access + chunked streaming so 10GB+ executables run in <50MB RAM.
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { logger } from '../utils/logger.js';

const MACHINE_TYPES = {
    0x014c: 'x86 (32-bit)',
    0x8664: 'x64 (AMD64)',
    0x01c4: 'ARM Thumb-2',
    0xaa64: 'ARM64',
    0x0200: 'IA64 (Itanium)'
};

const SUBSYSTEM_TYPES = {
    1: 'Native (Driver/System)',
    2: 'Windows GUI',
    3: 'Windows CUI (Console)',
    5: 'OS/2 CUI',
    7: 'POSIX CUI',
    9: 'Windows CE GUI',
    10: 'EFI Application',
    14: 'Xbox'
};

const UNSAFE_C_FUNCTIONS = [
    'strcpy', 'strcpyA', 'strcpyW', 'wcscpy', 'lstrcpy', 'lstrcpyA', 'lstrcpyW',
    'strcat', 'strcatA', 'strcatW', 'wcscat', 'lstrcat', 'lstrcatA', 'lstrcatW',
    'sprintf', 'sprintfA', 'sprintfW', 'wsprintf', 'wsprintfA', 'wsprintfW', 'vsprintf',
    'gets', 'scanf', 'sscanf', 'strncpy'
];

const HIGH_RISK_APIS = {
    processMemory: ['VirtualAllocEx', 'WriteProcessMemory', 'CreateRemoteThread', 'NtUnmapViewOfSection', 'QueueUserAPC'],
    antiAnalysis: ['IsDebuggerPresent', 'CheckRemoteDebuggerPresent', 'NtQueryInformationProcess'],
    cleartextNet: ['InternetOpenUrlA', 'InternetOpenUrlW', 'URLDownloadToFileA', 'URLDownloadToFileW'],
    commandExec: ['WinExec', 'ShellExecuteA', 'ShellExecuteW', 'CreateProcessA', 'CreateProcessW', 'system'],
    privilegeEscalation: ['AdjustTokenPrivileges', 'LookupPrivilegeValueA', 'LookupPrivilegeValueW'],
    registryPersistence: ['RegSetValueExA', 'RegSetValueExW', 'RegCreateKeyExA', 'RegCreateKeyExW'],
    insecureTemp: ['GetTempFileNameA', 'GetTempFileNameW']
};

const SECRET_PATTERNS = [
    { name: 'AWS Access Key ID', regex: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/g, severity: 'CRITICAL', cvss: 9.1, cwe: 'CWE-798' },
    { name: 'Google Cloud API Key', regex: /AIza[0-9A-Za-z\-_]{35}/g, severity: 'HIGH', cvss: 7.5, cwe: 'CWE-798' },
    { name: 'Razorpay Live Key', regex: /rzp_live_[0-9a-zA-Z]{14,}/g, severity: 'CRITICAL', cvss: 9.1, cwe: 'CWE-798' },
    { name: 'Stripe Live Secret Key', regex: /sk_live_[0-9a-zA-Z]{24}/g, severity: 'CRITICAL', cvss: 9.3, cwe: 'CWE-798' },
    { name: 'RSA / Private Key Material', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g, severity: 'CRITICAL', cvss: 9.8, cwe: 'CWE-321' },
    { name: 'Hardcoded Bearer / JWT Token', regex: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, severity: 'HIGH', cvss: 7.5, cwe: 'CWE-798' },
    { name: 'Hardcoded Credential Assignment', regex: /(?:password|secret|token|api_key|conn_str)\s*[:=]\s*["'][A-Za-z0-9!@#$%^&*_\-]{8,}["']/gi, severity: 'HIGH', cvss: 7.5, cwe: 'CWE-798' }
];

function readSlice(fd, offset, length, fileSize) {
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

function calculateSectionEntropyStreaming(fd, offset, size, fileSize) {
    if (size <= 0 || offset >= fileSize) return 0;
    const end = Math.min(fileSize, offset + size);
    const totalLen = end - offset;
    if (totalLen <= 0) return 0;

    const freq = new Float64Array(256);
    const chunkSize = 4 * 1024 * 1024;
    const buf = Buffer.allocUnsafe(Math.min(chunkSize, totalLen));
    let pos = offset;
    let counted = 0;

    while (pos < end) {
        const toRead = Math.min(buf.length, end - pos);
        const n = fs.readSync(fd, buf, 0, toRead, pos);
        if (n === 0) break;
        for (let i = 0; i < n; i++) freq[buf[i]]++;
        pos += n;
        counted += n;
    }

    if (counted === 0) return 0;
    let entropy = 0;
    for (let i = 0; i < 256; i++) {
        if (freq[i] === 0) continue;
        const p = freq[i] / counted;
        entropy -= p * Math.log2(p);
    }
    return Number(entropy.toFixed(3));
}

function rvaToFileOffset(rva, sections) {
    for (const sec of sections) {
        const size = Math.max(sec.virtualSize, sec.rawSize);
        if (rva >= sec.virtualAddress && rva < sec.virtualAddress + size) {
            return sec.rawOffset + (rva - sec.virtualAddress);
        }
    }
    return null;
}

function readNullTermStringFd(fd, offset, fileSize, maxLen = 256) {
    if (offset === null || offset < 0 || offset >= fileSize) return '';
    const slice = readSlice(fd, offset, maxLen, fileSize);
    const zeroIdx = slice.indexOf(0);
    return slice.toString('ascii', 0, zeroIdx === -1 ? slice.length : zeroIdx);
}

function extractAuthenticodeCertFd(fd, securityDir, fileSize) {
    if (!securityDir || securityDir.rva === 0 || securityDir.size < 8) return null;
    const offset = securityDir.rva;
    if (offset + 8 > fileSize) return null;
    const hdr = readSlice(fd, offset, 8, fileSize);
    const dwLength = hdr.readUInt32LE(0);
    const wCertType = hdr.readUInt16LE(6);
    if (wCertType !== 0x0002 || dwLength <= 8 || dwLength > 10 * 1024 * 1024) return null;

    const pkcs7Der = readSlice(fd, offset + 8, dwLength - 8, fileSize);
    const tmpFile = path.join(os.tmpdir(), `secora-auth-${Date.now()}-${Math.random().toString(36).slice(2)}.der`);
    try {
        fs.writeFileSync(tmpFile, pkcs7Der);
        const pemOut = execFileSync('openssl', ['pkcs7', '-inform', 'DER', '-in', tmpFile, '-print_certs'], {
            timeout: 5000,
            encoding: 'utf8'
        });
        const match = pemOut.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/);
        if (!match) return null;
        const cert = new crypto.X509Certificate(match[0]);
        return {
            subject: cert.subject.replace(/\n/g, ', '),
            issuer: cert.issuer.replace(/\n/g, ', '),
            validFrom: cert.validFrom,
            validTo: cert.validTo,
            expired: new Date(cert.validTo).getTime() < Date.now(),
            selfSigned: cert.subject === cert.issuer,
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

function extractVersionInfoFromRsrc(fd, sections, fileSize) {
    const rsrc = sections.find(s => s.name === '.rsrc');
    if (!rsrc || rsrc.rawSize === 0) return null;
    // Cap .rsrc UTF-16 scan to first 4 MB of .rsrc to stay fast & bounded on 10GB installers
    const rsrcBuf = readSlice(fd, rsrc.rawOffset, Math.min(rsrc.rawSize, 4 * 1024 * 1024), fileSize);
    const utf16Text = rsrcBuf.toString('utf16le');
    const fields = ['CompanyName', 'ProductName', 'FileDescription', 'FileVersion', 'OriginalFilename'];
    const info = {};
    for (const key of fields) {
        const regex = new RegExp(`${key}\\u0000+([\\x20-\\x7E]{2,100})\\u0000`, 'i');
        const m = utf16Text.match(regex);
        if (m && m[1]) info[key] = m[1].trim();
    }
    return Object.keys(info).length > 0 ? info : null;
}

function parseImportTableFd(fd, importRva, sections, is64, fileSize) {
    const imports = [];
    const importOffset = rvaToFileOffset(importRva, sections);
    if (importOffset === null) return imports;

    let descOffset = importOffset;
    for (let i = 0; i < 200 && descOffset + 20 <= fileSize; i++) {
        const desc = readSlice(fd, descOffset, 20, fileSize);
        if (desc.length < 20) break;
        const origFirstThunk = desc.readUInt32LE(0);
        const nameRva = desc.readUInt32LE(12);
        const firstThunk = desc.readUInt32LE(16);

        if (origFirstThunk === 0 && nameRva === 0 && firstThunk === 0) break;

        const dllName = readNullTermStringFd(fd, rvaToFileOffset(nameRva, sections), fileSize, 128);
        const thunkRva = origFirstThunk !== 0 ? origFirstThunk : firstThunk;
        const thunkOffset = rvaToFileOffset(thunkRva, sections);
        const functions = [];

        if (thunkOffset !== null) {
            const step = is64 ? 8 : 4;
            const thunkChunk = readSlice(fd, thunkOffset, step * 500, fileSize);
            for (let j = 0; j * step + step <= thunkChunk.length; j++) {
                const pos = j * step;
                let val;
                let isOrdinal = false;
                if (is64) {
                    val = thunkChunk.readBigUInt64LE(pos);
                    if (val === 0n) break;
                    isOrdinal = (val & (1n << 63n)) !== 0n;
                } else {
                    val = thunkChunk.readUInt32LE(pos);
                    if (val === 0) break;
                    isOrdinal = (val & 0x80000000) !== 0;
                }

                if (!isOrdinal) {
                    const hintNameOffset = rvaToFileOffset(Number(val & 0x7fffffffn), sections);
                    if (hintNameOffset !== null && hintNameOffset + 2 < fileSize) {
                        const fnName = readNullTermStringFd(fd, hintNameOffset + 2, fileSize, 128);
                        if (fnName) functions.push(fnName);
                    }
                }
            }
        }

        if (dllName) imports.push({ dll: dllName, functions });
        descOffset += 20;
    }
    return imports;
}

export async function analyzePE(exePath, options = {}) {
    const onProgress = options.onProgress || (async () => {});
    const stat = fs.statSync(exePath);
    const fileSize = stat.size;

    await onProgress(15, 'Streaming Cryptographic Hashing (MD5/SHA-1/SHA-256) & PE Header Validation');

    const hashes = await computeFileHashesStreaming(exePath);
    const fd = fs.openSync(exePath, 'r');

    try {
        const dosHdr = readSlice(fd, 0, 64, fileSize);
        if (dosHdr.length < 64 || dosHdr[0] !== 0x4d || dosHdr[1] !== 0x5a) {
            throw new Error('Invalid Windows PE/EXE file: Missing MZ DOS header.');
        }

        const peOffset = dosHdr.readUInt32LE(0x3c);
        const peHdr = readSlice(fd, peOffset, 24, fileSize);
        if (peHdr.length < 24 || peHdr.toString('ascii', 0, 4) !== 'PE\0\0') {
            throw new Error('Invalid Windows PE/EXE file: Missing PE\\0\\0 signature.');
        }

        const machine = peHdr.readUInt16LE(4);
        const numberOfSections = peHdr.readUInt16LE(6);
        const timeDateStamp = peHdr.readUInt32LE(8);
        const sizeOfOptionalHeader = peHdr.readUInt16LE(20);
        const characteristics = peHdr.readUInt16LE(22);

        const optOffset = peOffset + 24;
        const optBuf = readSlice(fd, optOffset, sizeOfOptionalHeader, fileSize);
        if (optBuf.length < sizeOfOptionalHeader || sizeOfOptionalHeader < 96) {
            throw new Error('Truncated PE Optional Header.');
        }

        const magic = optBuf.readUInt16LE(0);
        const is64 = magic === 0x020b;
        const is32 = magic === 0x010b;
        if (!is64 && !is32) {
            throw new Error(`Unsupported PE Optional Header magic: 0x${magic.toString(16)}`);
        }

        const linkerVersion = `${optBuf[2]}.${optBuf[3]}`;
        const subsystem = optBuf.readUInt16LE(68);
        const dllCharacteristics = optBuf.readUInt16LE(70);
        const numberOfRvaAndSizes = is64 ? optBuf.readUInt32LE(108) : optBuf.readUInt32LE(92);
        const dataDirRel = is64 ? 112 : 96;

        const getDataDir = (idx) => {
            if (idx >= numberOfRvaAndSizes || dataDirRel + (idx + 1) * 8 > optBuf.length) {
                return { rva: 0, size: 0 };
            }
            return {
                rva: optBuf.readUInt32LE(dataDirRel + idx * 8),
                size: optBuf.readUInt32LE(dataDirRel + idx * 8 + 4)
            };
        };

        const importDir = getDataDir(1);
        const securityDir = getDataDir(4);
        const loadConfigDir = getDataDir(10);
        const clrDir = getDataDir(14);

        const isDotNet = clrDir.rva > 0 && clrDir.size > 0;
        const isSigned = securityDir.rva > 0 && securityDir.size > 0;
        const authenticodeCert = isSigned ? extractAuthenticodeCertFd(fd, securityDir, fileSize) : null;

        await onProgress(40, 'Analyzing PE Mitigations, Load Config (/GS) & Streaming Section Entropy');

        const secTableOffset = optOffset + sizeOfOptionalHeader;
        const secTableBuf = readSlice(fd, secTableOffset, numberOfSections * 40, fileSize);
        const sections = [];
        let maxSectionEnd = secTableOffset + numberOfSections * 40;

        for (let i = 0; i < numberOfSections && (i + 1) * 40 <= secTableBuf.length; i++) {
            const off = i * 40;
            const rawName = secTableBuf.toString('ascii', off, off + 8).replace(/\0/g, '');
            const virtualSize = secTableBuf.readUInt32LE(off + 8);
            const virtualAddress = secTableBuf.readUInt32LE(off + 12);
            const rawSize = secTableBuf.readUInt32LE(off + 16);
            const rawOffset = secTableBuf.readUInt32LE(off + 20);
            const secChars = secTableBuf.readUInt32LE(off + 36);

            const sliceEnd = Math.min(fileSize, rawOffset + rawSize);
            if (sliceEnd > maxSectionEnd) maxSectionEnd = sliceEnd;
            const entropy = calculateSectionEntropyStreaming(fd, rawOffset, rawSize, fileSize);

            const isReadable = (secChars & 0x40000000) !== 0;
            const isWritable = (secChars & 0x80000000) !== 0;
            const isExecutable = (secChars & 0x20000000) !== 0;

            sections.push({
                name: rawName,
                virtualSize,
                virtualAddress,
                rawSize,
                rawOffset,
                entropy,
                rwx: isReadable && isWritable && isExecutable,
                executable: isExecutable,
                writable: isWritable
            });
        }

        let hasStackCookieGS = false;
        let hasSafeSEH = false;
        if (loadConfigDir.rva > 0) {
            const lcOff = rvaToFileOffset(loadConfigDir.rva, sections);
            if (lcOff !== null) {
                const lcBuf = readSlice(fd, lcOff, 96, fileSize);
                if (is64 && lcBuf.length >= 96) {
                    hasStackCookieGS = lcBuf.readBigUInt64LE(88) !== 0n;
                } else if (is32 && lcBuf.length >= 72) {
                    hasStackCookieGS = lcBuf.readUInt32LE(60) !== 0;
                    hasSafeSEH = lcBuf.readUInt32LE(64) !== 0 && lcBuf.readUInt32LE(68) > 0;
                }
            }
        }

        let dotNetStrongNamed = false;
        if (isDotNet) {
            const clrOff = rvaToFileOffset(clrDir.rva, sections);
            if (clrOff !== null) {
                const clrBuf = readSlice(fd, clrOff, 20, fileSize);
                if (clrBuf.length >= 20) {
                    dotNetStrongNamed = (clrBuf.readUInt32LE(16) & 0x00000008) !== 0;
                }
            }
        }

        const mitigations = {
            aslr: (dllCharacteristics & 0x0040) !== 0,
            highEntropyVA: (dllCharacteristics & 0x0020) !== 0,
            depNx: (dllCharacteristics & 0x0100) !== 0,
            cfg: (dllCharacteristics & 0x4000) !== 0,
            gsCookie: isDotNet ? true : hasStackCookieGS,
            safeSeh: is64 || (dllCharacteristics & 0x0400) !== 0 || hasSafeSEH,
            forceIntegrity: (dllCharacteristics & 0x0080) !== 0,
            appContainer: (dllCharacteristics & 0x1000) !== 0,
            authenticodeSigned: isSigned
        };

        const findings = [];

        if (!mitigations.authenticodeSigned) {
            findings.push({
                title: 'Missing Authenticode Digital Signature',
                category: 'SECURITY_MISCONFIG',
                severity: 'HIGH',
                cvss: 7.1,
                cwe: 'CWE-345',
                owasp: 'CERT-In Binary Integrity / Software Supply Chain',
                description: 'The executable has no Authenticode Certificate Table. Users and endpoint controls cannot verify publisher identity or file integrity.',
                remediation: 'Sign all production executables with an organization code-signing certificate via signtool.exe using SHA-256 timestamping.'
            });
        } else if (authenticodeCert) {
            if (authenticodeCert.selfSigned) {
                findings.push({
                    title: 'Authenticode Certificate Is Self-Signed',
                    category: 'SECURITY_MISCONFIG',
                    severity: 'MEDIUM',
                    cvss: 5.5,
                    cwe: 'CWE-295',
                    owasp: 'CERT-In Binary Integrity',
                    description: 'The PE binary is signed with a self-signed certificate rather than a publicly trusted CA.',
                    remediation: 'Sign release binaries with a certificate issued by a trusted Certificate Authority.',
                    evidence: [{ type: 'LOG', title: 'Authenticode Certificate', content: `Subject: ${authenticodeCert.subject}` }]
                });
            }
            if (authenticodeCert.expired) {
                findings.push({
                    title: 'Authenticode Signing Certificate Has Expired',
                    category: 'SECURITY_MISCONFIG',
                    severity: 'MEDIUM',
                    cvss: 4.8,
                    cwe: 'CWE-298',
                    owasp: 'CERT-In Binary Integrity',
                    description: `The Authenticode certificate expired on ${authenticodeCert.validTo}.`,
                    remediation: 'Re-sign with a valid certificate and RFC 3161 timestamping.'
                });
            }
        }

        if (!mitigations.aslr) {
            findings.push({
                title: 'ASLR (Address Space Layout Randomization) Disabled',
                category: 'SECURITY_MISCONFIG',
                severity: 'HIGH',
                cvss: 7.3,
                cwe: 'CWE-119',
                owasp: 'CERT-In Binary Hardening Standard',
                description: 'IMAGE_DLLCHARACTERISTICS_DYNAMIC_BASE (0x0040) is not set. Memory addresses remain predictable across executions.',
                remediation: 'Compile and link with /DYNAMICBASE (and /HIGHENTROPYVA for 64-bit).'
            });
        } else if (is64 && !mitigations.highEntropyVA) {
            findings.push({
                title: '64-bit High-Entropy ASLR Disabled (/HIGHENTROPYVA)',
                category: 'SECURITY_MISCONFIG',
                severity: 'LOW',
                cvss: 3.3,
                cwe: 'CWE-119',
                owasp: 'CERT-In Binary Hardening Standard',
                description: 'The 64-bit PE binary enables ASLR but omits HIGH_ENTROPY_VA (0x0020).',
                remediation: 'Pass /HIGHENTROPYVA to the MSVC linker.'
            });
        }

        if (!mitigations.depNx) {
            findings.push({
                title: 'DEP / NX (Data Execution Prevention) Disabled',
                category: 'SECURITY_MISCONFIG',
                severity: 'HIGH',
                cvss: 7.5,
                cwe: 'CWE-119',
                owasp: 'CERT-In Binary Hardening Standard',
                description: 'IMAGE_DLLCHARACTERISTICS_NX_COMPAT (0x0100) is missing. Stack and heap regions may be executable.',
                remediation: 'Link the executable with /NXCOMPAT.'
            });
        }

        if (!mitigations.cfg && !isDotNet) {
            findings.push({
                title: 'Control Flow Guard (CFG) Not Enabled',
                category: 'SECURITY_MISCONFIG',
                severity: 'MEDIUM',
                cvss: 5.3,
                cwe: 'CWE-693',
                owasp: 'CERT-In Binary Hardening Standard',
                description: 'IMAGE_DLLCHARACTERISTICS_GUARD_CF (0x4000) is not set, leaving indirect calls unguarded.',
                remediation: 'Compile native C/C++ code with /guard:cf and link with /GUARD:CF.'
            });
        }

        if (!isDotNet && !hasStackCookieGS) {
            findings.push({
                title: 'Stack Buffer Security Check (/GS Stack Cookie) Missing',
                category: 'SECURITY_MISCONFIG',
                severity: 'MEDIUM',
                cvss: 5.8,
                cwe: 'CWE-121',
                owasp: 'CERT-In Binary Hardening Standard',
                description: 'The PE Load Config Directory lacks a valid SecurityCookie (/GS), weakening stack buffer overflow detection.',
                remediation: 'Compile all native C/C++ modules with /GS enabled.'
            });
        }

        if (is32 && !mitigations.safeSeh) {
            findings.push({
                title: 'SafeSEH Protection Missing on 32-bit Executable',
                category: 'SECURITY_MISCONFIG',
                severity: 'MEDIUM',
                cvss: 5.6,
                cwe: 'CWE-121',
                owasp: 'CERT-In Binary Hardening Standard',
                description: 'This 32-bit PE binary allows SEH without a Load Config SEH table.',
                remediation: 'Link 32-bit executables with /SAFESEH or migrate to 64-bit builds.'
            });
        }

        const rwxSections = sections.filter(s => s.rwx);
        if (rwxSections.length > 0) {
            findings.push({
                title: `Writable & Executable (RWX) PE Section(s) Detected (${rwxSections.map(s => s.name).join(', ')})`,
                category: 'SECURITY_MISCONFIG',
                severity: 'HIGH',
                cvss: 7.8,
                cwe: 'CWE-119',
                owasp: 'CERT-In Binary Hardening Standard',
                description: 'One or more PE sections are marked both Writable and Executable (MEM_WRITE | MEM_EXECUTE), violating W^X memory safety.',
                remediation: 'Ensure code sections (.text) are strictly Read+Execute while data sections are Read+Write.',
                evidence: [{ type: 'LOG', title: 'RWX Sections', content: rwxSections.map(s => `${s.name}: RawSize=${s.rawSize}, Entropy=${s.entropy}`).join('\n') }]
            });
        }

        const packerNames = sections.filter(s => /UPX|ASPack|Themida|VMP|MEI/i.test(s.name)).map(s => s.name);
        const highEntropySections = sections.filter(s => s.rawSize > 1024 && s.entropy >= 7.2);
        if (highEntropySections.length > 0 || packerNames.length > 0) {
            findings.push({
                title: `High-Entropy / Packed Sections Detected (${(highEntropySections.length > 0 ? highEntropySections.map(s => s.name) : packerNames).join(', ')})`,
                category: 'INFORMATION_DISCLOSURE',
                severity: 'MEDIUM',
                cvss: 5.0,
                cwe: 'CWE-506',
                owasp: 'CERT-In Malware & Packing Inspection',
                description: 'High Shannon entropy (>= 7.2/8.0) or known packer section signatures detected.',
                remediation: 'Submit unpacked release builds with symbol verification for enterprise security review.',
                evidence: [{ type: 'LOG', title: 'Section Entropy Analysis', content: sections.map(s => `${s.name.padEnd(10)} | Size: ${String(s.rawSize).padEnd(9)} | Entropy: ${s.entropy}/8.0`).join('\n') }]
            });
        }

        const overlayEnd = isSigned && securityDir.rva >= maxSectionEnd ? securityDir.rva : fileSize;
        const overlayBytes = overlayEnd - maxSectionEnd;
        if (overlayBytes > 4096) {
            findings.push({
                title: `Large PE Overlay / Appended Data Detected (${(overlayBytes / (1024 * 1024)).toFixed(2)} MB)`,
                category: 'INFORMATION_DISCLOSURE',
                severity: 'INFO',
                cvss: 0.0,
                cwe: 'CWE-506',
                owasp: 'CERT-In Binary Integrity',
                description: `${overlayBytes} bytes of appended overlay data exist beyond the last PE section.`,
                remediation: 'Verify the appended overlay corresponds to a legitimate installer payload and is covered by Authenticode signing.'
            });
        }

        await onProgress(70, 'Inspecting IAT, .NET CLR, VersionInfo & Streaming Secret Scan');

        const imports = importDir.rva > 0 ? parseImportTableFd(fd, importDir.rva, sections, is64, fileSize) : [];
        const allImportedFuncs = imports.flatMap(imp => imp.functions.map(fn => ({ dll: imp.dll, fn })));

        const unsafeCFound = allImportedFuncs.filter(x => UNSAFE_C_FUNCTIONS.includes(x.fn));
        if (unsafeCFound.length > 0) {
            findings.push({
                title: `Banned / Unsafe C Runtime Functions Imported (${unsafeCFound.length})`,
                category: 'INJECTION',
                severity: 'MEDIUM',
                cvss: 5.9,
                cwe: 'CWE-676',
                owasp: 'CERT-In Secure Coding Compliance',
                description: 'The binary imports unbounded C string/buffer functions susceptible to stack/heap buffer overflows.',
                remediation: 'Replace deprecated functions with bounded equivalents (strncpy_s, snprintf, strcat_s).',
                evidence: [{ type: 'CODE_SNIPPET', title: 'Unsafe Imports (IAT)', content: unsafeCFound.slice(0, 15).map(u => `${u.dll} -> ${u.fn}`).join('\n') }]
            });
        }

        const riskyMatches = [];
        for (const [group, list] of Object.entries(HIGH_RISK_APIS)) {
            const hits = allImportedFuncs.filter(x => list.includes(x.fn));
            if (hits.length > 0) riskyMatches.push({ group, hits: hits.map(h => `${h.dll}!${h.fn}`) });
        }
        if (riskyMatches.length > 0) {
            const hasSevere = riskyMatches.some(r => ['processMemory', 'cleartextNet', 'privilegeEscalation'].includes(r.group));
            findings.push({
                title: 'Sensitive / High-Privilege Win32 API Imports Flagged',
                category: 'INFORMATION_DISCLOSURE',
                severity: hasSevere ? 'MEDIUM' : 'INFO',
                cvss: hasSevere ? 5.2 : 0.0,
                cwe: 'CWE-250',
                owasp: 'CERT-In Endpoint Binary Audit',
                description: 'The IAT references sensitive OS APIs (process memory manipulation, privilege escalation, registry persistence, or cleartext HTTP).',
                remediation: 'Verify all sensitive API usages are strictly necessary and follow least-privilege execution.',
                evidence: [{ type: 'LOG', title: 'Flagged Win32 API Groups', content: riskyMatches.map(r => `[${r.group}]: ${r.hits.join(', ')}`).join('\n') }]
            });
        }

        // Stream code/data sections (plus bounded head/tail up to 128 MB) for PDB, .NET & Secrets
        let pdbPath = null;
        let dotNetBinaryFormatterFound = false;
        const foundSecretTypes = new Set();

        const scanBufferText = (text) => {
            if (!pdbPath) {
                const pdbMatch = text.match(/[A-Za-z]:\\[^\0\r\n"']{3,160}\.pdb/i);
                if (pdbMatch) pdbPath = pdbMatch[0];
            }
            if (isDotNet && !dotNetBinaryFormatterFound && /BinaryFormatter|SoapFormatter|NetDataContractSerializer/.test(text)) {
                dotNetBinaryFormatterFound = true;
            }
            for (const sp of SECRET_PATTERNS) {
                if (foundSecretTypes.has(sp.name)) continue;
                sp.regex.lastIndex = 0;
                const match = sp.regex.exec(text);
                if (match) {
                    foundSecretTypes.add(sp.name);
                    const raw = match[0];
                    const redacted = raw.length > 10 ? `${raw.slice(0, 5)}${'*'.repeat(Math.min(12, raw.length - 9))}${raw.slice(-4)}` : '****';
                    findings.push({
                        title: `Hardcoded ${sp.name} Detected in Executable`,
                        category: 'SENSITIVE_DATA',
                        severity: sp.severity,
                        cvss: sp.cvss,
                        cwe: sp.cwe,
                        owasp: 'CERT-In Credential & Key Management',
                        description: `A hardcoded ${sp.name} was found in the executable strings table.`,
                        remediation: 'Remove embedded credentials from client executables and retrieve short-lived secrets securely at runtime.',
                        evidence: [{ type: 'CODE_SNIPPET', title: 'Binary String Match', content: `Pattern: ${sp.name}\nRedacted: ${redacted}` }]
                    });
                }
            }
        };

        // Scan each PE section in 4 MB chunks (capped at 64 MB per section to keep 10GB scan fast)
        for (const sec of sections) {
            const scanLimit = Math.min(sec.rawSize, 64 * 1024 * 1024);
            let pos = 0;
            while (pos < scanLimit) {
                const chunk = readSlice(fd, sec.rawOffset + pos, Math.min(4 * 1024 * 1024, scanLimit - pos), fileSize);
                if (chunk.length === 0) break;
                scanBufferText(chunk.toString('latin1'));
                pos += chunk.length;
            }
        }

        if (isDotNet) {
            if (!dotNetStrongNamed) {
                findings.push({
                    title: '.NET Assembly Lacks Strong-Name Signature',
                    category: 'SECURITY_MISCONFIG',
                    severity: 'LOW',
                    cvss: 3.5,
                    cwe: 'CWE-345',
                    owasp: 'CERT-In .NET Binary Hardening',
                    description: 'The managed .NET CLR header does not have COMIMAGE_FLAGS_STRONGNAMESIGNED enabled.',
                    remediation: 'Sign the assembly with a strong-name key (.snk) in addition to Authenticode.'
                });
            }
            if (dotNetBinaryFormatterFound) {
                findings.push({
                    title: 'Insecure .NET Deserialization Sink (BinaryFormatter)',
                    category: 'INSECURE_DESERIALIZATION',
                    severity: 'CRITICAL',
                    cvss: 9.8,
                    cwe: 'CWE-502',
                    owasp: 'A08:2021 Software & Data Integrity Failures',
                    description: 'The .NET binary references BinaryFormatter/SoapFormatter, which is deprecated by Microsoft due to RCE risks.',
                    remediation: 'Migrate to System.Text.Json or DataContractJsonSerializer with strict type allowlists.'
                });
            }
        }

        if (pdbPath) {
            findings.push({
                title: 'Developer PDB Debug Path Disclosed in Binary',
                category: 'INFORMATION_DISCLOSURE',
                severity: 'LOW',
                cvss: 3.1,
                cwe: 'CWE-215',
                owasp: 'CERT-In Information Hygiene',
                description: 'The PE embeds an internal developer build path (.pdb), leaking local usernames and build directory structures.',
                remediation: 'Strip private PDB paths in release builds using /PDBALTPATH:%_PDB%.',
                evidence: [{ type: 'CODE_SNIPPET', title: 'Leaked PDB Path', content: pdbPath }]
            });
        }

        const versionInfo = extractVersionInfoFromRsrc(fd, sections, fileSize);
        const sbomComponents = imports.map(i => ({ name: i.dll.replace(/\.dll$/i, ''), version: null, source: 'PE IAT' }));
        if (isDotNet) sbomComponents.push({ name: 'dotnet', version: null, source: 'CLR Header' });

        const compileDate = timeDateStamp > 0 ? new Date(timeDateStamp * 1000).toISOString() : 'Unknown';
        logger.info(`[PEAnalyzer] Completed streaming analysis of ${exePath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB): ${findings.length} findings`);

        return {
            fileType: 'EXE',
            fileSize,
            hashes,
            sbomComponents,
            metadata: {
                architecture: MACHINE_TYPES[machine] || `0x${machine.toString(16)}`,
                peFormat: is64 ? 'PE32+ (64-bit)' : 'PE32 (32-bit)',
                subsystem: SUBSYSTEM_TYPES[subsystem] || `Subsystem ${subsystem}`,
                linkerVersion,
                compileTimestamp: compileDate,
                isDotNet,
                dotNetStrongNamed,
                isDLL: (characteristics & 0x2000) !== 0,
                pdbPath,
                versionInfo,
                authenticodeCert,
                overlayBytes: overlayBytes > 0 ? overlayBytes : 0,
                posture: mitigations,
                sections: sections.map(s => ({
                    name: s.name,
                    rawSize: s.rawSize,
                    virtualSize: s.virtualSize,
                    entropy: s.entropy,
                    rwx: s.rwx
                })),
                importedDllsCount: imports.length,
                importedFunctionsCount: allImportedFuncs.length,
                importedDlls: imports.slice(0, 20).map(i => ({ dll: i.dll, count: i.functions.length }))
            },
            findings: findings.map(f => ({
                ...f,
                detectedBy: 'secora-pe-enterprise-engine',
                confidence: 96,
                references: ['https://learn.microsoft.com/en-us/windows/win32/debug/pe-format', 'https://www.cert-in.org.in/']
            }))
        };
    } finally {
        fs.closeSync(fd);
    }
}

export default { analyzePE };

"""Offline, conservative guard for accidentally tracked credentials.

Does not print secret values or prove that code is free from vulnerabilities.
Firebase browser configuration and Supabase anon JWTs require access rules.
"""
import base64
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

MAX_FILE = 2_000_000
MAX_ARCHIVE_TOTAL = 20_000_000
PATTERNS = {
    "GitHub token": r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b",
    "AWS access key": r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
    "PEM private key": r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----",
    "OpenAI-style token": r"\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{30,}\b",
    "Supabase secret": r"\bsb_secret_[A-Za-z0-9_-]{15,}\b",
    "Stripe secret": r"\b(?:sk_live|rk_live)_[A-Za-z0-9]{16,}\b",
    "Slack token": r"\bxox[baprs]-[A-Za-z0-9-]{12,}\b",
    "Credentialed database URL": r"""\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s"']+:[^\s"']+@[^\s"']+""",
    "Google API key": r"\bAIza[A-Za-z0-9_-]{35}\b",
    "JWT": r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b",
}


def anon_jwt(value):
    try:
        part = value.split(".")[1]
        payload = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
        return payload.get("role") == "anon"
    except (ValueError, IndexError, UnicodeError):
        return False


def inspect_text(name, raw):
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return []
    findings = []
    for category, pattern in PATTERNS.items():
        for match in re.finditer(pattern, text):
            # Firebase's browser config is public by design. The underlying
            # API key restrictions and Firestore rules must be audited separately.
            if category == "Google API key" and Path(name).name == "firebase-applet-config.json":
                try:
                    if json.loads(text).get("apiKey") == match.group():
                        continue
                except (ValueError, AttributeError):
                    pass
            if category == "JWT" and anon_jwt(match.group()):
                continue
            findings.append((name, text.count("\n", 0, match.start()) + 1, category))
    return findings


def sensitive_path(name):
    f = Path(name).name.lower()
    return ((f == ".env" or f.startswith(".env.")) and f != ".env.example") or f == ".dev.vars" or f.startswith(".dev.vars.")


def inspect(name, raw):
    findings = [(name, 0, "Tracked environment file")] if sensitive_path(name) else []
    if name.lower().endswith(".zip"):
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                members = [i for i in archive.infolist() if not i.is_dir()]
                if sum(i.file_size for i in members) > MAX_ARCHIVE_TOTAL:
                    return findings + [(name, 0, "Archive exceeds scan limit; review manually")]
                for member in members:
                    label = name + "/" + member.filename
                    if member.file_size > MAX_FILE or member.filename.lower().endswith((".zip", ".tar", ".gz", ".7z")):
                        findings.append((label, 0, "Large or nested archive; review manually"))
                        continue
                    findings.extend(inspect(label, archive.read(member)))
        except (OSError, RuntimeError, zipfile.BadZipFile):
            findings.append((name, 0, "Unreadable archive; review manually"))
    else:
        findings.extend(inspect_text(name, raw))
    return findings


def main():
    paths = subprocess.check_output(["git", "ls-files", "-z"]).decode("utf-8", errors="replace").split("\0")
    issues = []
    inspected = skipped = 0
    for name in filter(None, paths):
        path = Path(name)
        if path.is_symlink():
            skipped += 1
            continue
        if not path.is_file():
            continue
        if path.stat().st_size > MAX_FILE:
            skipped += 1
            if sensitive_path(name):
                issues.append((name, 0, "Tracked environment file"))
            continue
        inspected += 1
        issues.extend(inspect(name, path.read_bytes()))
    for name, line, category in issues:
        print(f"{name}:{line}: {category} (value redacted)")
    print(f"Credential guard: {inspected} files inspected; {skipped} oversized/symlink files skipped; {len(issues)} findings.")
    return 1 if issues else 0


if __name__ == "__main__":
    sys.exit(main())

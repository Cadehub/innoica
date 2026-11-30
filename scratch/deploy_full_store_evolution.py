import tarfile
import os
import sys
import time
import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

VPS_HOST = "169.58.183.37"
VPS_USER = "root"
VPS_PASS = "Bdbec+Aeyana"
REMOTE_DIR = "/opt/innoica"
ARCHIVE_NAME = "innoica_store_evolution.tar.gz"

print(f"Creating local deployment archive: {ARCHIVE_NAME}...", flush=True)

ITEMS_TO_ARCHIVE = [
    "packages/shared/src",
    "packages/database/migrations",
    "services/ai-runtime/src",
    "services/whatsapp-worker/src",
    "services/speech-worker/audio_utils.py",
    "services/speech-worker/transcriber.py",
    "apps/web/src",
    "docker-compose.server.yml",
]

with tarfile.open(ARCHIVE_NAME, "w:gz") as tar:
    for item in ITEMS_TO_ARCHIVE:
        if os.path.exists(item):
            tar.add(item, arcname=item)
            print(f"  + Added: {item}", flush=True)

print(f"\nConnecting to VPS {VPS_HOST}...", flush=True)
ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(VPS_HOST, username=VPS_USER, password=VPS_PASS, timeout=30)
print("SSH connection established.", flush=True)

sftp = ssh.open_sftp()
print("Uploading archive...", flush=True)
sftp.put(ARCHIVE_NAME, f"{REMOTE_DIR}/{ARCHIVE_NAME}")
sftp.close()

if os.path.exists(ARCHIVE_NAME):
    os.remove(ARCHIVE_NAME)
print("Archive uploaded and local file cleaned up.", flush=True)

print("\nExtracting archive and ensuring upload directories on VPS...", flush=True)
setup_cmd = f"""
mkdir -p {REMOTE_DIR}/data/uploads
chmod 777 {REMOTE_DIR}/data/uploads
tar -xzf {REMOTE_DIR}/{ARCHIVE_NAME} -C {REMOTE_DIR}
rm -f {REMOTE_DIR}/{ARCHIVE_NAME}
"""
stdin, stdout, stderr = ssh.exec_command(setup_cmd)
exit_code = stdout.channel.recv_exit_status()
if exit_code != 0:
    print("Setup error:", stderr.read().decode("utf-8", errors="replace"))
    sys.exit(1)
print("Files extracted and upload directory configured.", flush=True)

print("\nTriggering Docker Compose build & up for updated services (web, ai-runtime, whatsapp-worker, speech-worker)...", flush=True)
rebuild_cmd = f"""
cd {REMOTE_DIR} && \
docker compose -f docker-compose.server.yml build web ai-runtime whatsapp-worker speech-worker && \
docker compose -f docker-compose.server.yml up -d web ai-runtime whatsapp-worker speech-worker
"""
stdin, stdout, stderr = ssh.exec_command(rebuild_cmd, timeout=900)
exit_status = stdout.channel.recv_exit_status()
print(f"Rebuild finished with exit code: {exit_status}", flush=True)

out = stdout.read().decode("utf-8", errors="replace")
print("STDOUT tail (last 1200 chars):")
print(out[-1200:], flush=True)
if exit_status != 0:
    err = stderr.read().decode("utf-8", errors="replace")
    print("STDERR:")
    print(err, flush=True)

print("\nWaiting 15 seconds for services to settle...", flush=True)
time.sleep(15)

print("\n=== VERIFICATION: DOCKER CONTAINERS STATUS ===", flush=True)
stdin, stdout, stderr = ssh.exec_command('docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"')
print(stdout.read().decode("utf-8", errors="replace"), flush=True)

print("\n=== VERIFICATION: SERVICE HEALTH CHECKS ===", flush=True)
for port, name in [(3050, "Web App"), (4001, "WhatsApp Worker"), (4002, "AI Runtime"), (4004, "Speech Worker")]:
    if port == 3050:
        stdin, stdout, stderr = ssh.exec_command(f"curl -s -I http://127.0.0.1:{port}")
        lines = stdout.read().decode("utf-8", errors="replace").splitlines()
        print(f"Port {port} ({name}):", lines[0] if lines else "NO_RESPONSE", flush=True)
    else:
        stdin, stdout, stderr = ssh.exec_command(f"curl -s http://127.0.0.1:{port}/health")
        print(f"Port {port} ({name}):", stdout.read().decode("utf-8", errors="replace").strip(), flush=True)

print("\n=== VERIFICATION: WEB HTTPS & HOMEPAGE ===", flush=True)
stdin, stdout, stderr = ssh.exec_command("curl -s -I https://innoica.cbservices.services")
print(stdout.read().decode("utf-8", errors="replace"), flush=True)

print("\n=== VERIFICATION: ACTIVE WHATSAPP SESSION STATUS ===", flush=True)
stdin, stdout, stderr = ssh.exec_command("curl -s http://127.0.0.1:4001/api/sessions/3d27295b-f325-427c-aedf-a67493c19a75/status")
print(stdout.read().decode("utf-8", errors="replace"), flush=True)

ssh.close()
print("\nDeployment script completed!", flush=True)

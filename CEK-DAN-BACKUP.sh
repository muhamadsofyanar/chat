#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")"
die(){ echo "STOP — $*" >&2; exit 1; }
[[ $EUID == 0 ]] || die "jalankan dengan sudo bash"
command -v docker >/dev/null || die "jalankan di host Docker VPS"
[[ -f Dockerfile.check && -d backend ]] || die "ekstrak paket lengkap dahulu"
app=
for c in $(docker ps -q --filter label=com.docker.compose.service=app); do
 if [[ $(docker exec "$c" printenv APP_URL 2>/dev/null || true) == https://chat.goodworks.biz.id ]]; then
  [[ -z "$app" ]] || die "terdapat dua aplikasi GoodWorks"
  app=$c
 fi
done
[[ -n "$app" ]] || die "container app GoodWorks aktif tidak ditemukan"
project=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$app")
[[ -n "$project" ]] || die "project tidak ditemukan"
db=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=mysql)
[[ "$db" =~ ^[0-9a-f]+$ ]] || die "MySQL harus satu dan aktif"
docker exec "$app" sh -ec 'test "$DB_NAME" = wa_assistant && test "$DB_HOST" = mysql && test "$DB_PATH" = /app/data/wa-assistant.db && test -s /app/data/.license-machine-id' || die "konfigurasi berbeda"
query(){ docker exec "$db" sh -ec 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql -uroot -NB wa_assistant -e "$1"' sh "$1"; }
provider=$(query "SELECT value FROM app_settings WHERE \`key\`='ai_provider' LIMIT 1")
case "$provider" in ""|openrouter|deepseek) ;; *) die "provider AI khusus aktif, periksa kompatibilitas sebelum update";; esac
dir=$(mktemp -d /root/goodworks-backup-XXXXXXXX)
echo "Lokasi privat $dir"
docker inspect -f '{{.Name}} {{.Image}} {{range .Mounts}}{{.Destination}}={{.Source}} {{end}}' "$app" "$db" > "$dir/volumes.txt"
for mount in /app/data /home/chatlop/.config /var/lib/mysql; do grep -Fq "$mount=" "$dir/volumes.txt" || die "volume $mount tidak ditemukan"; done
echo "Membangun pemeriksa dan aplikasi sebelum masa pemeliharaan..."
checker=$(docker build -q -f Dockerfile.check .)
docker build -q -f Dockerfile . > "$dir/image.txt"
temp=
cleanup(){
 if [[ -n "$temp" ]]; then docker rm -fv "$temp" >/dev/null || echo "Periksa container uji $temp"; fi
}
trap cleanup EXIT
pass=$(openssl rand -hex 24)
mysqlimage=$(docker inspect -f '{{.Image}}' "$db")
temp=$(docker run -d --network none -e MYSQL_ROOT_PASSWORD="$pass" -e MYSQL_DATABASE=gw_rehearsal "$mysqlimage")
trial(){ docker exec -i "$temp" sh -ec 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql -uroot -h127.0.0.1 -NB gw_rehearsal'; }
for i in {1..120}; do if trial <<< 'SELECT 1' >/dev/null 2>&1; then break; fi; sleep 2; done
trial <<< 'SELECT 1' >/dev/null || die "MySQL uji belum siap"
echo "Menghentikan app $app. Jika dibatalkan sebelum redeploy, jalankan docker start $app setelah memastikan tidak ada app pengganti."
docker stop -t 60 "$app"
[[ $(docker inspect -f '{{.State.Running}}' "$app") == false ]] || die "aplikasi masih aktif"
query 'SELECT COUNT(*) FROM chat_histories' > "$dir/chat-count.txt"
grep -Eq '^[1-9][0-9]*$' "$dir/chat-count.txt" || die "riwayat kosong"
docker exec "$db" sh -ec 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysqldump -uroot --single-transaction --quick --hex-blob --no-tablespaces --set-gtid-purged=OFF --routines --triggers --events wa_assistant' | gzip -1 > "$dir/mysql.sql.gz"
docker cp -a "$app:/app/data/." - > "$dir/app-data.tar"
docker cp -a "$app:/home/chatlop/.config/." - > "$dir/license-state.tar"
cd "$dir"
tar -tf app-data.tar > files.txt
grep -Eq '(^|/)wa-(assistant|session-agent-[0-9]+)\.db$' files.txt || die "sesi WA tidak ada"
tar -tf license-state.tar >/dev/null
sha256sum mysql.sql.gz app-data.tar license-state.tar > SHA256SUMS
sha256sum -c SHA256SUMS
gzip -dc mysql.sql.gz | trial
mkdir -p trial/data
grep -E '^(\./)?wa-(assistant|session-agent-[0-9]+)\.db(-wal|-shm|-journal)?$' files.txt > sessions.txt
tar -xf app-data.tar -C trial/data --verbatim-files-from -T sessions.txt
docker run --rm --network "container:$temp" -v "$dir/trial/data:/copy/data" -e DB_HOST=127.0.0.1 -e DB_NAME=gw_rehearsal -e DB_USER=root -e DB_PASS="$pass" -e GOODWORKS_UPGRADE=1 -e DB_PATH=/copy/data/wa-assistant.db "$checker" > check.log 2>&1 || die "lihat $dir/check.log secara privat"
grep -q REHEARSAL_OK check.log || die "uji belum selesai"
after=$(trial <<< 'SELECT COUNT(*) FROM chat_histories')
[[ "$after" == "$(cat chat-count.txt)" ]] || die "jumlah pesan berubah"
echo "LULUS — $after baris chat. Backup di $dir. App lama tetap berhenti. Lanjutkan redeploy pada resource yang sama."

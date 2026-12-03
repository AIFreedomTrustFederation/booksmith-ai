#!/usr/bin/env bash
# Install signed upstream CLI locally without uploading any manuscript.
set -euo pipefail
umask 077
export PATH="$HOME/.local/bin:$PATH"
for cmd in java curl gpg python3 bash; do
  command -v "$cmd" >/dev/null || { echo "Required command: $cmd" >&2; exit 2; }
done
if command -v verapdf >/dev/null; then
  verapdf --version
  verapdf --list 2>&1 | grep -E '(^|[^[:alnum:]])ua2([^[:alnum:]]|$)'
  exit 0
fi
base="$HOME/.local/share/booksmith/validators"
mkdir -p "$base" "$HOME/.local/bin"
evidence="$(mktemp -d "$base/verapdf-install.XXXXXXXX")"
target="$evidence/application"
echo "Installation evidence: $evidence"
cd "$evidence"
export GNUPGHOME="$evidence/gnupg"
mkdir -m 700 "$GNUPGHOME"
origin="https://software.verapdf.org"
for file in verapdf-installer.zip verapdf-installer.zip.asc; do
  curl --fail --location --proto '=https' --proto-redir '=https' --retry 2 --output "$file" "$origin/releases/$file"
done
curl --fail --location --proto '=https' --proto-redir '=https' --retry 2 --output KEY "$origin/keys/KEY"
fingerprint="13DD102B4DD69354D12DE5A83184863278B17FE7"
gpg --batch --import KEY
gpg --batch --with-colons --fingerprint "$fingerprint" | grep -F "fpr:::::::::$fingerprint:"
gpg --batch --status-fd 1 --verify verapdf-installer.zip.asc verapdf-installer.zip > signature.log 2>&1
awk -v f="$fingerprint" '$1=="[GNUPG:]" && $2=="VALIDSIG" && ($3==f || $NF==f) {ok=1} END{exit !ok}' signature.log
sha256sum verapdf-installer.zip > installer.sha256
python3 - "$target" <<'PY'
from pathlib import Path
from zipfile import ZipFile
from xml.sax.saxutils import escape
import shutil
import sys
with ZipFile("verapdf-installer.zip") as z:
    jars=[n for n in z.namelist() if Path(n).name.startswith("verapdf-izpack-installer-") and n.endswith(".jar")]
    if len(jars)!=1:
        raise SystemExit("Exactly one upstream installer JAR required")
    with z.open(jars[0]) as src, open("installer.jar","xb") as dst:
        shutil.copyfileobj(src,dst)
target=escape(sys.argv[1])
Path("install.xml").write_text(f"""<AutomatedInstallation langpack="eng">
<com.izforge.izpack.panels.htmlhello.HTMLHelloPanel id="welcome"/>
<com.izforge.izpack.panels.target.TargetPanel id="install_dir">
<installpath>{target}</installpath>
</com.izforge.izpack.panels.target.TargetPanel>
<com.izforge.izpack.panels.packs.PacksPanel id="sdk_pack_select">
<pack index="0" name="veraPDF GUI" selected="false"/>
<pack index="1" name="veraPDF CLI" selected="true"/>
<pack index="2" name="veraPDF Documentation" selected="false"/>
<pack index="3" name="veraPDF Sample Plugins" selected="false"/>
</com.izforge.izpack.panels.packs.PacksPanel>
<com.izforge.izpack.panels.install.InstallPanel id="install"/>
<com.izforge.izpack.panels.finish.FinishPanel id="finish"/>
</AutomatedInstallation>
""")
PY
java -Djava.awt.headless=true -jar installer.jar install.xml 2>&1 | tee installation.log
launcher="$(python3 - "$target" <<'PY'
from pathlib import Path
import sys
paths=[p for p in Path(sys.argv[1]).rglob("verapdf") if p.is_file()]
if len(paths)!=1:
    raise SystemExit("Expected exactly one CLI launcher")
print(paths[0])
PY
)"
bash "$launcher" --version | tee version.log
bash "$launcher" --list 2>&1 | tee profiles.log
grep -Eq '(^|[^[:alnum:]])ua2([^[:alnum:]]|$)' profiles.log
wrapper="$HOME/.local/bin/verapdf"
test ! -e "$wrapper" && test ! -L "$wrapper"
( set -o noclobber; printf '#!%s\nexec %q %q "$@"\n' "$(command -v bash)" "$(command -v bash)" "$launcher" > "$wrapper" )
chmod 700 "$wrapper"
"$wrapper" --version
echo "PDF/UA-2 CLI ready: $wrapper"
echo "Installation evidence: $evidence"

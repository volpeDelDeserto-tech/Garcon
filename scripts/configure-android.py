from pathlib import Path
import os,re,shutil,json
root=Path('android/app')
version=json.loads(Path('package.json').read_text())['version']
assert re.fullmatch(r'(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})',version)

p=root/'build.gradle'
s=p.read_text()
s,n=re.subn(r'versionCode\s+\d+',f"versionCode {int(os.getenv('GITHUB_RUN_NUMBER','1'))}",s,count=1)
assert n==1
s,n=re.subn(r'versionName\s+["\'][^"\']+["\']',f'versionName "{version}"',s,count=1)
assert n==1
p.write_text(s)
res=root/'src/main/res'
dest=res/'drawable-nodpi';dest.mkdir(exist_ok=True)
shutil.copyfile('icons/icon-512.png',dest/'garcon_icon.png')
p=root/'src/main/AndroidManifest.xml';s=p.read_text()
s=re.sub(r'android:icon="[^"]+"','android:icon="@drawable/garcon_icon"',s)
s=re.sub(r'android:roundIcon="[^"]+"','android:roundIcon="@drawable/garcon_icon"',s)
p.write_text(s)
# Android 15 opt-out while using the app's established safe-area layout.
p=res/'values/styles.xml'
s=p.read_text()
if 'name="AppTheme.NoActionBar"' in s:
    s=re.sub(r'(<style name="AppTheme.NoActionBar"[^>]*>)',r'\1\n        <item name="android:windowOptOutEdgeToEdgeEnforcement">true</item>',s,count=1)
    p.write_text(s)

# Register the local bridge after Capacitor sync; keep existing appId.
java=root/'src/main/java/it/garcon/app'
assert (java/'MainActivity.java').is_file(), 'MainActivity Capacitor mancante'
for source in ['MainActivity.java','GarconUpdatesPlugin.java']:
    shutil.copyfile(Path('scripts/android-native')/source,java/source)

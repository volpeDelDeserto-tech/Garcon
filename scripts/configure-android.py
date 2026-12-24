from pathlib import Path
import os,re,shutil
root=Path('android/app')
p=root/'build.gradle'
s=p.read_text()
s,n=re.subn(r'versionCode\s+\d+',f"versionCode {int(os.getenv('GITHUB_RUN_NUMBER','1'))}",s,count=1)
assert n==1
s,n=re.subn(r'versionName\s+["\'][^"\']+["\']','versionName "0.5.0"',s,count=1)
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

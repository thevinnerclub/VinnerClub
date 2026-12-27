// Switches the iPhone App target to manual signing with the given team and provisioning profile.
// Edits only the build settings that set the app's bundle id, so Swift package targets are left alone.
//   node scripts/ios-signing.mjs TEAM_ID "Profile name"
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [team, profile] = process.argv.slice(2);
if (!team || !profile) {
    console.error('Usage: node scripts/ios-signing.mjs TEAM_ID "Profile name"');
    process.exit(1);
}
const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
let s = readFileSync(file, 'utf8');
let n = 0;
s = s.replace(/buildSettings = \{([^{}]*?PRODUCT_BUNDLE_IDENTIFIER = [^;]+;[^{}]*?)\};/g, (_m, body) => {
    n += 1;
    const clean = body
        .replace(/\n\s*CODE_SIGN_STYLE = [^;]+;/g, '')
        .replace(/\n\s*DEVELOPMENT_TEAM = [^;]+;/g, '')
        .replace(/\n\s*PROVISIONING_PROFILE_SPECIFIER = [^;]+;/g, '')
        .replace(/\n\s*"?CODE_SIGN_IDENTITY(\[sdk=iphoneos\*\])?"? = [^;]+;/g, '');
    const add = `\n\t\t\t\tCODE_SIGN_STYLE = Manual;\n\t\t\t\tDEVELOPMENT_TEAM = ${team};\n\t\t\t\tPROVISIONING_PROFILE_SPECIFIER = "${profile.replace(/"/g, '\\"')}";\n\t\t\t\t"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Distribution";`;
    return `buildSettings = {${add}${clean}};`;
});
if (!n) {
    console.error('Could not find the App target build settings in project.pbxproj');
    process.exit(1);
}
writeFileSync(file, s);
console.log(`✔ Manual signing set on ${n} App build configurations (team ${team}, profile "${profile}")`);

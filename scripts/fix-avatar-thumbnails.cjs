'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

function main() {
    const candidates = process.argv[2]
        ? [path.resolve(process.argv[2])]
        : [process.cwd(), path.join(os.homedir(), 'SillyTavern')];
    const root = candidates.find(directory =>
        fs.existsSync(path.join(directory, 'config.yaml')) &&
        fs.existsSync(path.join(directory, 'start.sh'))
    );
    if (!root) {
        throw new Error('找不到酒馆目录。请在酒馆目录里运行，或把安装路径作为参数传入。');
    }

    const configPath = path.join(root, 'config.yaml');
    const requireFromTavern = createRequire(path.join(root, 'package.json'));
    const { parseDocument, isMap } = requireFromTavern('yaml');
    const original = fs.readFileSync(configPath, 'utf8');
    const config = parseDocument(original);
    if (config.errors.length || !isMap(config.contents)) {
        throw new Error('config.yaml 无法解析，请先检查文件格式。');
    }

    const dataRoot = path.resolve(root, config.get('dataRoot') || './data');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const size = [288, 432];
    const cacheTypes = ['avatar', 'persona'];
    const settings = [
        [['thumbnails', 'enabled'], true],
        [['thumbnails', 'format'], 'png'],
        ...cacheTypes.map(type => [['thumbnails', 'dimensions', type], size]),
    ];

    let changed = false;
    for (const [keys, value] of settings) {
        const current = config.getIn(keys, true);
        if (JSON.stringify(current?.toJSON()) !== JSON.stringify(value)) {
            config.setIn(keys, value);
            changed = true;
        }
    }

    if (changed) {
        const backup = `${configPath}.bak-${timestamp}`;
        fs.copyFileSync(configPath, backup, fs.constants.COPYFILE_EXCL);

        const temporaryDirectory = fs.mkdtempSync(path.join(root, '.avatar-thumbnails-'));
        const temporaryConfig = path.join(temporaryDirectory, 'config.yaml');
        try {
            const mode = fs.statSync(configPath).mode & 0o777;
            fs.writeFileSync(temporaryConfig, config.toString(), { mode });
            fs.chmodSync(temporaryConfig, mode);
            fs.renameSync(temporaryConfig, configPath);
        } finally {
            fs.rmSync(temporaryDirectory, { recursive: true, force: true });
        }
        console.log(`配置备份：${backup}`);
    }

    const users = fs.existsSync(dataRoot) ? fs.readdirSync(dataRoot, { withFileTypes: true }) : [];
    for (const user of users.filter(entry => entry.isDirectory())) {
        for (const type of cacheTypes) {
            const cachePath = path.join(dataRoot, user.name, 'thumbnails', type);
            if (fs.existsSync(cachePath)) {
                fs.renameSync(cachePath, `${cachePath}.bak-${timestamp}`);
                console.log(`已备份旧缓存：${user.name}/thumbnails/${type}`);
            }
        }
    }

    console.log('已设置 PNG，角色头像和人设头像均为 288×432。请启动酒馆并刷新网页。');
}

try {
    main();
} catch (error) {
    console.error(`处理失败：${error.message}`);
    process.exitCode = 1;
}

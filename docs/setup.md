# 在电脑上试用 / Try on desktop

## 本地 Studio

从项目根目录执行 `npm run preview`，打开终端给出的本机地址，选择或导入配方。在桌面设置对话框中选择客户端，打开该客户端的聊天窗口。调试已开启时点**临时应用**。端口默认自动查找，填写端口只会连接指定端口。成功后，已连接的端口会显示在输入框中，便于原路还原。

如果应用还没打开，macOS 下的三个客户端，以及 Windows 下的 Antigravity，可点**启动并临时应用**。此操作使用本机默认安装路径启动客户端并启用本机调试，或复用已有的调试窗口，不会替你关闭其他进程。打开聊天窗口后核对回执。其余平台、非默认安装路径和未启用调试的已运行应用，请按下方说明手动操作。

点击**移除临时主题**只清理匹配窗口内的临时效果。不会删除之前保存的主题、其他插件或登录服务。已有 watcher 可能再次应用主题，需先停止它。关闭调试端口需要完全退出客户端，再按平时的方式打开。

## 从网页或首次使用

在线页面和独立试玩页不会连接你的桌面。在桌面设置对话框里选择目标应用、系统和连接方式。使用 Git 和 Node.js 22.13 或更新版本。若已下载项目，直接进入项目根目录即可。

1. 首次获取项目时，复制并执行对话框中的 Git 命令。
2. 下载当前的 `recipe.json`，把它放到项目根目录，与 `package.json` 同级。若浏览器重命名了文件，请核对名称。配方可能包括私有图片和模型规则，保留在本机即可。
3. 已启用本机调试时选「已开启调试」，否则先保存工作并完全退出客户端，再选「启动或复用」。Windows 和 Linux 上启动 Codex 或 DSH 需填实际的可执行文件绝对路径。Windows 命令在 PowerShell 中执行。复制当前应用命令，在项目根目录运行，再打开一段对话。
4. 若返回零个更新窗口，检查目标应用和调试端口，确认有打开的聊天页面。若已有其他集成接管窗口，先在该集成中检查配置。请按回执核对成功、跳过和失败的窗口数。需要还原时单独执行移除命令。

## Local Studio

Run `npm run preview` from a checkout. Open the loopback URL, pick or import a recipe, then choose a desktop app in the setup dialog. With an open chat and local debugging enabled, select **Apply temporarily**. Leave the port blank to discover it, or enter an explicit port to use only that endpoint. The dialog keeps the successful port for cleanup.

For a closed app, select **Launch & apply** on macOS for any of the three desktop apps, or on Windows for Antigravity. This starts the default installation with local debugging or reuses an existing debug window. It never closes a running app. Open a chat and check the result. Use the manual steps below for other platforms, custom app locations and apps already running without debugging.

**Remove temporary theme** cleans the matching temporary windows. It leaves saved recipes, other plugins and login services intact. Stop an existing watcher first to prevent automatic reapplication. To turn off debugging, quit the app completely and reopen it normally.

## Online or first use

The online and standalone previews generate commands without contacting a desktop app. Choose the target app, operating system and connection method in the setup dialog. Use Git and Node.js 22.13 or newer.

1. Run the Git commands once, or open a terminal in the existing project folder.
2. Download the current `recipe.json` and place it beside `package.json`. Check that the browser kept the filename. Recipes can contain private images or matching rules, so keep this file local.
3. Choose **Already debugging** for an open debug session. Otherwise, save your work, quit the app fully, and choose **Launch or reuse**. Starting Codex or DSH on Windows or Linux requires its absolute executable path. Use PowerShell on Windows. Run the generated apply command from the project folder and open a chat.
4. Check the counts of updated, skipped and failed windows. If nothing changed, check the selected app, port, open chat and any other theme integration. Run the removal command separately when you want to undo the change.

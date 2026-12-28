# Phones and browsers

Use Yokai from a phone or browser on the **same network** as your Mac. There is no cloud service: the device talks to your Mac, which must be on and running Yokai. It does not work away from that network by itself.

## Pair a phone

1. Turn on **Settings → Devices → Allow paired devices to connect**.
2. Choose **Add device** and scan the code with the phone's camera. A code works once, for 5 minutes.
3. The browser warns about the connection the first time, because the certificate is your Mac's own. Continue to the site.
4. Choose **Allow** on the Mac.

You can add the page to the phone's Home Screen. If that app is later removed in Settings, delete it and add it again.

## What it can do

A paired device runs Yokai itself: threads, approvals, files, Changes, Git, terminals and most settings. On a phone, swipe between threads, the chat and the workspace.

These stay on the Mac: turning remote access on or off, pairing, MCP servers and their secrets, agent sign-in, and opening files in an editor. The [browser](browser.md) is not available either.

**A paired device can do whatever you can do at the Mac**, including running commands. Remove a lost phone at once in **Settings → Devices**.

## While it is on

Closing the window leaves Yokai running in the Dock; **Quit** stops it. To run without the desktop app, use the [background service](cli.md).

If your Mac is reached by a network address instead of its name, a new address means pairing again.

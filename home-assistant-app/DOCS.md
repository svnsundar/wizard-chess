# Wizard Chess

Open **Wizard Chess** in the sidebar to play. Everything runs in your browser: the
computer opponent (Stockfish) runs on your device, not on Home Assistant.

## Playing a friend on their own phone

1. In the sidebar page, choose **A friend, two devices**, then **Starts the game**, and
   press **Start and get a code**.
2. A room code, a link and a QR code appear. On the other phone, tablet or computer
   (same home network), scan the QR code or open the link.

Phones join on the app's own port (8099 by default), straight on your home network, so
they don't need a Home Assistant login. The link uses Home Assistant's address on your
network, which the app looks up by itself.

You can also open `http://<your Home Assistant address>:8099/` on any device and play
from there without the sidebar.

## Configuration

- **Address for phones** (`join_url`, optional): the address shown in the link and QR
  code, if the one found automatically is wrong (for example when Home Assistant has
  several network connections), e.g. `http://192.168.1.20:8099`.

### Network

- **8099/tcp**: the port phones join on. Change it if 8099 is taken. If you clear it,
  the game still works in the sidebar, but other devices can't join.

## Privacy

Nothing leaves your network. The app serves the game and relays the moves of
two-device games; it keeps no data and has no access to your devices or entities.

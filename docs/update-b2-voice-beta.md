# Update B.2 — Safe Play Light

Candidate **B2-2.0.4**, reviewed December 1, 2026. Every signed-in player can opt in under the same rules. The game uses account authentication, accepted friendships, room membership and moderation status. It collects no date of birth, identity document or age estimate for voice.

## Using voice

Join a friend party, a hosted Friends match, or a password-protected 1v1 or 5v5 Arena. Open **Settings → Safety & Voice**, select the channel and choose **Enable voice**. The server checks the active game session and presence of an accepted friend before the client asks for microphone permission. Each participant enables voice separately. In 5v5 only accepted friends on the same team can hear one another. Moving into an Arena ends party voice. Public rooms, ranked matches, tournaments and spectator seats have no Arena voice channel.

Hold **V** or the microphone button to talk. The indicator changes while transmitting. A focused button also supports Space and Enter. Open mic is available in Settings. Tap the active open-mic indicator or choose **Disable voice** to stop. Leaving, disconnecting, switching accounts, signing out or hiding the page releases capture. Rejoining requires fresh authorization and opt-in. Microphone denial leaves gameplay, reporting, blocking and text controls available.

Players can change an individual speaker’s volume, mute a speaker, mute everyone or block an account. A block applies in both directions. A mute applies to the listener. The optional household PIN locks voice for one account across devices. Any player can use this control. Setting it requires entering the PIN twice. Unlocking it requires the PIN and never starts capture automatically.

## Privacy and moderation

| Data | Access and retention |
| --- | --- |
| Voice | The server terminates the encrypted connection, checks the recipients and forwards each frame. Audio stays in transient buffers. The relay stores no recordings or transcripts. The playback packet contains the speaker’s account name and PCM samples. Players do not receive peer IP addresses. |
| Contact and device preferences | The server stores account IDs, action and time for blocks and mutes until removed. The household lock stores a salt and PIN digest until unlocked. Device volume, microphone mode and per-speaker volume are local preferences scoped to the signed-in account. The browser or OS manages microphone permission. |
| Moderation | A report stores reporter, target, written reason and time. Reports may include an existing match reference. Resolution records the administrator and time. The audit entry records the report ID and decision note. The game exposes review and action history only to authenticated administrators. Reports and audits have no automatic expiry. |
| Backups | The existing server backup job keeps up to seven private automatic SQLite snapshots. Migration snapshots have a separate retention lifecycle. A database backup can include earlier contact preferences and moderation records. |

Players should keep addresses and contact details private. Listeners can record speech on their own devices. The relay cannot prevent disclosure of information a player chooses to say. These points and the reporting controls are available inside the Safety Center in English, Arabic, Spanish, French and Turkish.

### Handling a serious report

1. Open **Safety & Voice → Moderation reports → View reports**. Open reports categorized as threats or inappropriate contact appear first, oldest first within each priority. Review the written report, account names, time and available match context in the moderation tools.
2. For an ongoing threat, use the existing administrator controls to mute or remove the account as warranted. A moderator mute ends active voice. An administrator can pause voice for the entire server from the Safety Center. Base decisions on available evidence. No audio recording is available for review.
3. Escalate credible threats of imminent harm or inappropriate contact to the service’s designated safety lead through its private incident channel. Follow the operator’s emergency reporting procedure where necessary. Keep identifying details within the authorized review team.
4. Record the evidence considered, action taken and any escalation reference in **Review outcome**, then resolve the report. The audited resolution includes the report ID. A second administrator should review serious cases and verify that the restriction took effect before reopening communications.

The operator still needs to identify the duty contact and backup, exercise the handoff, and approve retention and escalation procedures. Automated tests cover the game’s queue, access controls and action delivery.

## Transport and operation

The hosted game, Android WebView, Windows WebView2 and official GitHub Pages client use the authenticated game relay. Hosted clients use WSS. A direct development connection can use HTTP only on loopback. The server accepts an HTTPS game origin over direct TLS or from a trusted TLS terminator that sets `X-Forwarded-Proto: https`. The proxy must replace the incoming header and preserve the external Host. Loopback proxy peers are trusted by default. For a separate proxy, configure its verified immediate socket IP(s) in the site environment’s comma-separated `RX_VOICE_TLS_PROXIES`. The provider’s client-facing IP or an arbitrary forwarded client address is unsuitable. The official Pages origin also needs to be in the existing `RX_ORIGINS` setting, as it is in the default server configuration.

Before rollout, check the real hosting proxy and use two staging accounts through its public WSS endpoint. The deployment smoke check verifies the TLS upgrade for both game origins. It sends no player credentials or audio. The on-device and two-account staging checks are still required for release.

The relay admits one voice connection per authenticated game seat up to the configured game capacity. Each speaker sends 800 mono 16 kHz samples per 50 ms frame, about 32 kB/s of raw upstream audio. Recipients get base64 frames. The server limits input to 24 frames per second and drops frames under backpressure. Clients use an AudioWorklet with a legacy Web Audio fallback and bound the playback queue. No voice code runs on the game render loop.

**Emergency shutdown.** An administrator can pause voice immediately across connected sessions. The pause survives restart. Alternatively set `RX_VOICE_ENABLED=0` and restart the site. This operator override takes precedence over the in-game control. Resuming voice allows a new opt-in.

**Rollback.** The previous deployment is commit `1a6b484a7e60efc8ff94867c42c8b28aecac1967`. Preserve the current player database, set `RX_VOICE_ENABLED=0`, then restore the application files from that revision. The old server does not enforce the new PIN or the administrator’s saved pause. The B.2 database additions are additive. A local rollback drill verified that the archived server booted against a candidate database, authenticated the existing session with voice disabled and preserved the lock and SQLite integrity. The last published installers are available separately. [Server source](https://github.com/RecoilXDev/Recoil-X/tree/1a6b484a7e60efc8ff94867c42c8b28aecac1967) · [Android 2.0.3](https://github.com/RecoilXDev/Recoil-X/releases/tag/b1-webview-hotfix-203) · [Windows installer](https://github.com/RecoilXDev/Recoil-X/releases/tag/b1-native-icons-2026-11-30)

## Candidate verification

The evidence below uses a disposable game database, trusted local WSS, Node 24 and Linux Chromium with synthetic microphone input. Native packages are version **2.0.4**. The page identifies the candidate in `meta[name="rx-voice-revision"]`. Device sign-off should attach the Git commit and installer checksum, OS and browser/WebView versions, device and headset models, expected and observed result, and a log or screenshot with credentials and personal information removed.

| Scenario | Result | Evidence and limits |
| --- | --- | --- |
| Two-player private party | PASS | Two Chromium clients captured, transmitted, decoded and scheduled non-silent audio in both directions. Friends-hosted matches also forwarded PCM. Physical speaker quality is pending. |
| Private 1v1 | PASS | Both password-protected duel seats exchanged PCM through the actual relay. |
| Private 5v5 | PASS | All ten seats sent PCM. Even mutually accepted opponents received no opponent audio. |
| Individual mute | PASS | The selected speaker’s playback gain went to zero. The server stopped forwarding in that direction. |
| Volume adjustment | PASS | With two speakers, changing one to 40% at 75% master changed its gain to 30% while the other stayed at 75%. |
| Player blocking | PASS | The block ended the two-player session, prevented a new join and removed the friendship. |
| Reporting | PASS | A serious report reached the administrator queue and an audited resolution. Ordinary accounts received access denial. The human response drill is pending. |
| Different rooms | PASS | A separate friend party received no match audio during the 5v5 run. |
| Unauthorized account | PASS | An authenticated player outside the requested room and an account without a live session could not join. |
| Microphone denied | PASS | Chromium displayed the denial, returned to voice-off and allowed the same player to continue and retry. |
| Disconnect and rejoin | PASS | Socket loss closed voice. A returning game connection required a fresh voice join. Room exit ended the media tracks. |
| Sign-out and account switch | PASS | The previous account’s media tracks ended, including during a change of signed-in identity. |
| Emergency disable | PASS | An administrator stopped active sessions, blocked new joins and canceled a pending microphone start. A late permission result released its tracks. |
| Android APK | PARTIAL | The signed 2.0.4 APK builds. Independent manifest inspection confirmed RECORD_AUDIO and an optional microphone hardware feature. Device permission, denial, app backgrounding, microphone and speaker tests are pending. |
| Low-end PC | NOT TESTED | Measure actual gameplay with voice off and on, recording FPS, frame times, audio gaps and crashes. Target at least 30 FPS on supported low-end devices and 60 FPS on capable devices. |
| Ten-player match | PASS | A two-minute local 5v5 run on `4cc5533` delivered all 94,800 expected teammate frames from 23,700 transmitted frames. The 95th-percentile local relay delivery time was 6.6 ms. WAN latency, physical mouth-to-ear latency and extended hosting load are pending. |
| Universal eligibility | PASS | Ordinary accounts with no age field joined under the same rules. The optional PIN, bilateral blocks, channel membership and moderator restrictions were enforced independently. |

Run the protocol and account tests with `node --test tests/update-b2-*.test.mjs`. Set `RX_VOICE_LOAD_SECONDS=120` to exercise the longer match locally. The browser fixture uses the same Playwright and Chrome configuration as the existing Update B browser workflow. Native package CI builds the APK and Windows installer for pull requests. [Multiplayer tests](../tests/update-b2-multiplayer.test.mjs) · [Browser tests](../tests/update-b2-browser-smoke.mjs) · [Candidate checks](https://github.com/RecoilXDev/Recoil-X/pull/49/checks)

**Stable release approval is pending.** Remaining device checks include Android, Windows installer, iOS Safari and a supported Smart TV with and without a microphone. Verify hardware permission revocation and audio routing, the B.1 WebView and caching fixes, invitation expiry, all five languages, theme consistency, soldier and weapon rendering, collision and movement, and sustained gameplay with voice on. Record separate results for the production proxy, human moderation drill, physical performance and release approval.

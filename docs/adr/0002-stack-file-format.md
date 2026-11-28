# Stack files are a custom binary container: JSON header plus raw float32 samples

A saved Stack (SPEC §11) is one `.stack` file: the magic bytes `SPECSTAK`, a uint32 format version, a uint32 header length, a UTF-8 JSON header (Stack settings, a pool of Recordings, the Tracks in order with names and Derivations), then every pooled Recording's samples as little-endian float32. We chose this because it stores the Recordings exactly as they are in memory (so Load restores the Stack exactly, Derived Tracks included), needs no runtime dependency, and a Recording shared by a Track and its Derived Tracks is stored once and referenced by index, which keeps the shared object identity on load. The cost is that students cannot open a Stack file in other tools; Export WAV covers that.

## Considered Options

- **JSON with base64 samples**: simplest to read, but a third larger, and slow to build for a minute of 48 kHz audio per Track.
- **ZIP of WAV files plus a manifest**: inspectable in other tools, but needs a ZIP library or a hand-written ZIP writer and reader with CRC-32, and 16-bit WAV would round the float samples, so Load would not restore the Stack exactly.

## Consequences

- Files outlive the code that wrote them. Any change to the header or layout bumps `STACK_FILE_VERSION` (`src/stack/stackFile.ts`); a file from a newer version is refused with a plain message, and a reader must keep loading every older version.
- Settings and modulation parameters missing from a file take their defaults, and modulation parameters are saved as a whole object, so adding a field (e.g. a new slider) does not need a version bump.

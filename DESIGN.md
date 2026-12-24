# Kotoba interface contract

- **Audience and task:** word puzzle players who want to make one short daily guess run. The first view must show the six-by-five board and a usable keyboard immediately.
- **Product cue:** a quiet editorial game table. Wordle supplies the familiar feedback rules; Chainle informed the dark, warm, restrained atmosphere. Kotoba keeps its own wordmark, copy, layout, and board treatment.
- **Useful difference:** the session feels like a personal notebook around one shared UTC puzzle; results and streaks stay local, while the server protects the answer and validates guesses.
- **States to show:** initial loading, unavailable backend with retry, five-letter correction, rejected dictionary word, in-progress board, win, loss, restored run, help, statistics, share, sound on/off, reduced motion.
- **Color:** brass is the single brand accent. Muted green, ochre, and slate are semantic answer feedback only; warm ivory is the primary text and the surrounding palette stays neutral.
- **Geometry:** corners use the 2, 4, 6, 8, 12, and 16px scale with full circles for status dots. Keep the same scale across controls, tiles, cards, and dialogs.
- **Type and icons:** Geist for interface text, Georgia for editorial headings and the wordmark; Lucide for the icon set.
- **Motion:** short tactile key sounds and tile reveals, one three-note win flourish, a visible sound switch, and no animated travel when reduced motion is requested.
- **Target status:** the supplied Wordle and Chainle pages were inspected as references. No generated target image was available after Canva required reauthentication; implementation is reviewed against this contract and the rendered page.

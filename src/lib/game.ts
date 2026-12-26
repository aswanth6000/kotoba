export type TileMark = "correct" | "present" | "absent";

export type GuessRow = {
  word: string;
  marks: TileMark[];
  pending?: boolean;
};

export type GameStatus = "in_progress" | "won" | "lost";

export type GameSnapshot = {
  guesses: GuessRow[];
  status: GameStatus;
  answer?: string | null;
};

export function scoreGuess(guess: string, answer: string): TileMark[] {
  const marks: TileMark[] = Array(5).fill("absent");
  const usedAnswerLetters = Array(5).fill(false);

  for (let index = 0; index < 5; index += 1) {
    if (guess[index] === answer[index]) {
      marks[index] = "correct";
      usedAnswerLetters[index] = true;
    }
  }

  for (let guessIndex = 0; guessIndex < 5; guessIndex += 1) {
    if (marks[guessIndex] === "correct") continue;
    for (let answerIndex = 0; answerIndex < 5; answerIndex += 1) {
      if (!usedAnswerLetters[answerIndex] && guess[guessIndex] === answer[answerIndex]) {
        marks[guessIndex] = "present";
        usedAnswerLetters[answerIndex] = true;
        break;
      }
    }
  }

  return marks;
}

export function keyboardMarks(guesses: GuessRow[]) {
  const rank: Record<TileMark, number> = { absent: 1, present: 2, correct: 3 };
  const result: Record<string, TileMark> = {};
  for (const row of guesses) {
    if (row.pending) continue;
    row.word.split("").forEach((letter, index) => {
      const mark = row.marks[index];
      if (!result[letter] || rank[mark] > rank[result[letter]]) result[letter] = mark;
    });
  }
  return result;
}

# The word-meaning model

`vectors.bin` and `words.txt` are a smaller packing of **potion-base-8M** by Minish Lab
(https://huggingface.co/minishlab/potion-base-8M, commit `bf8b056651a2c21b8d2565580b8569da283cab23`),
published under the MIT licence (as declared on its model page). It is a static model distilled from BAAI/bge-base-en-v1.5.

It turns a piece of text into 256 numbers so that texts with similar meanings get similar numbers.
The app reads it from disk (`src/lib/ai/meaning.ts`). Nothing is sent anywhere and it costs nothing to run.

To rebuild the files, download `model.safetensors` and `tokenizer.json` from that commit, then run
`npx tsx scripts/pack-meaning-model.ts <folder>`.

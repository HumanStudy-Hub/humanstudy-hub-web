## Hallucination as a bug

*“Human mind may often be better than rational.”* The line comes from the evolutionary psychologists Leda Cosmides and John Tooby.

In AI, hallucination is usually treated as a bug. A model states something false with confidence, and we measure it, suppress it, and try to train it away. That makes sense when all we want is a correct answer.

But we increasingly ask agents to do something else: to live among others. They negotiate, cooperate, and play roles in simulated societies. In that setting, I began to wonder whether “how do we remove hallucination?” was the only question worth asking.

## Human biases hold groups together

Humans are not rational either. When everyone around us picks the wrong answer, we tend to pick it too. We trust someone more because of a title. After doing someone a favor, we like them more. Psychology has a name for these tendencies: cognitive biases.

![A researcher reads a picture book: on the savanna, people run from a lion together.](/blog/hallucination-social-savanna.jpg "cover")

But seen another way, they are what lets us form groups. On the ancient savanna, one person could hardly fend off a predator; a group could. And a group moves as one not because everyone works out the odds alone, but because people follow their companions, defer to the experienced, and remember who helped them. The one who runs when everyone runs often outlives the one who stops to think it through.

Most of these tendencies come from heuristics, mental shortcuts that are not precise but are fast, and that make it easier for people to act together. From the view of evolutionary psychology, irrationality is not a defect to be fixed. It is the glue of group life: these not-quite-rational tendencies are what turn individuals into a collective.

## LLMs take shortcuts too

LLMs take shortcuts too. A growing body of work suggests that they often answer by pattern matching: finding a familiar structure and filling it in. The same shortcut produces systematic hallucination, errors that are not random but follow the patterns in the training data. Much of that data is human writing, human biases included.

So the two may share a root. In humans, heuristics produce cognitive biases. In LLMs, pattern matching produces systematic hallucination. If human biases are part of what makes us social, then an agent’s hallucinations may be part of what makes it social.

## Testing it with CogMir

To test this, we built [CogMir](https://arxiv.org/abs/2405.14744), starting from a reframing of hallucination. By hallucination we do not mean making facts up at random, but systematic hallucination: departures from the correct answer that are structured and predictable, because they come from the training data and the human biases inside it. In this sense, hallucination can be set side by side with cognitive bias. We then rebuilt classic social psychology experiments as multi-agent scenarios, covering seven cognitive biases: the herd effect, the authority effect, the Ben Franklin effect, confirmation bias, the halo effect, the rumor chain effect, and the gambler’s fallacy. We then compared seven LLMs with the human findings from the original studies.

The results split in two. For prosocial biases, the ones that help people get along, such as conformity, obedience to authority, and the halo effect, agents behaved much like humans. For biases that have little to do with getting along, such as how rumors spread or the gambler’s fallacy, agents parted ways with us.

In other words, the irrationality agents inherited from us is mostly the social kind.

The differences were just as telling. Agents conformed more, not less, when someone disagreed or when the answer was uncertain, and they were more sensitive than people to social status and certainty. They are social, but in a shape of their own.

## A feature, not a bug

This changed how I think about hallucination in agents. If part of it is the same thing that helps humans live together, then in social settings it may be a feature, not a bug. The goal is not to eliminate it everywhere. It is to understand it, measure it, and decide how much of it we want.

To be clear, what I offer here is an interpretation, not a proof. The link between hallucination and social intelligence is an argument drawn from evolutionary psychology and behavioral evidence.

That question, how much bias we want and how to set it, led to my next project. If biases can be features, we should be able to dial them up or down. That is what [CoBRA](https://doi.org/10.1145/3772318.3790804) does, which I later wrote about in [Calibrating Agents for Quantifiable, Reproducible Behavior](/blog/calibrating-agent-behavior).

## References

1. [Exploring Prosocial Irrationality for LLM Agents: A Social Cognition View](https://arxiv.org/abs/2405.14744)
2. [CoBRA: Programming Cognitive Bias in Social Agents Using Classic Social Science Experiments](https://doi.org/10.1145/3772318.3790804)

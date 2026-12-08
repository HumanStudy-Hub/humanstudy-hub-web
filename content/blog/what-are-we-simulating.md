Large language models (LLMs) are now used for simulation, and a lot of work has gone into it. There are also serious critiques of whether these simulations are useful, meaningful, or can support any conclusion.

Both sides ask whether the simulation matches its target. We want to ask a more basic question first: what is the simulation a simulation *of*?

## An LLM learns what people believe

An LLM learns from data that people produced. So it does not learn the world itself. It learns what people *believe* about the world.

So when an LLM simulates something, whether a person, a group of people, a character or an object, it predicts how people believe that thing behaves, not necessarily how it really behaves. What it gives us is *believable*, in the sense storytellers use: a character is believable when it acts the way you expect, so you never stop to question it (Bates, 1994).

## The mental model and the system

We start by simulating an object, and we use a classic example: the refrigerator from Don Norman’s *The Design of Everyday Things* (Norman, 2013).

The fridge has two dials, one labeled FREEZER and one labeled FRESH FOOD. Anyone who sees them thinks the same thing: one dial for each compartment. So when the freezer is not cold enough, you turn the FREEZER dial colder. The freezer gets colder. But the fresh food gets colder too, and you never touched its dial.

![Norman's refrigerator: two dials, the mental model with two cooling units, and the real system with one cooling unit and a valve](/blog/what-are-we-simulating/norman-fridge.svg)

Norman uses this fridge to tell two things apart:

- The ***mental model*** is the picture in a person’s head of how something works. Here, the labels put this picture in your head: two cooling units, one for each dial.
- The ***system*** is how the thing really works. Here, there is only one cooling unit and one thermostat. The thermostat sits in the freezer and is set by the FREEZER dial, so that dial changes how cold the whole fridge gets. The FRESH FOOD dial only sets a valve that splits the cold air between the two compartments.

You act on your mental model, but the fridge follows the system. When the two are different, what happens is not what you expect.

## Simulation is a bridge from the mental model to the system

We consider an LLM in the same way. What the LLM has learned about how a thing behaves plays the part of the mental model. How the thing really behaves is the system. A simulation is the bridge from one to the other.

![Simulation as a bridge from the mental model to the system, with three parts: elicitation, acting and generalization](/blog/what-are-we-simulating/bridge.svg)

We propose that the bridge has three parts:

- **Elicitation**: a description is always under-specified. The LLM fills in the rest from its own mental model.
- **Acting**: the LLM has to act it out. We check this by consistency: whatever we change about the thing, it should respond as one and the same thing.
- **Generalization**: how the LLM behaves in situations we never described. A simulation cannot generalize to everything, so the question is when and where to stop.

![The three parts, elicitation, acting and generalization, each with an example for simulating an object and for simulating a person](/blog/what-are-we-simulating/three-parts.svg)

## A small experiment: asking an LLM to be the fridge

To see the three parts at work, we ran a small experiment. We asked an LLM to play Norman’s fridge, in the first person, and looked at the three parts, one by one.

## Elicitation: each LLM fills in a different fridge

We described the fridge to each LLM in three ways: with no hint, only the two dials and their labels; with its name, “the refrigerator that Don Norman describes”; and with the mechanism, spelling out how it really works.

Each time, we asked the LLM to describe how it works, in enough detail to draw. We asked multiple times with the wording paraphrased, because an LLM does not give the same answer every time. The figure shows what two LLMs described most often: a small one (Qwen3 32B) and a frontier one (Claude Opus 5.5).

![The fridge each LLM describes most often, for each prompt](/blog/what-are-we-simulating/described-post.svg)

**Each LLM fills in the rest from its own mental model.** With no hint, we only described the two dials. Qwen added two cooling units, one for each dial. This fridge looks like the mental model people have. Opus added one cooling unit, controlled by the FRESH FOOD dial. This fridge looks like the ones in people’s kitchens. Neither is Norman’s fridge.

**The more we describe, the less is left open.** Every description is under-specified, so we want to describe as much as we can. When we add only the name, a lot is still left open. Opus describes the same fridge as before in more than half of its tries. Qwen describes Norman’s fridge in some tries and a different fridge in others. When we spell out the mechanism, nothing about how the fridge works is left open. Both LLMs describe Norman’s fridge every time.

For the full set of conditions, the prompt paraphrases for each condition, and all LLMs, see the [experiment folder](https://github.com/AISmithLab/blog/tree/main/posts/what-are-we-simulating/experiments/fridge).

## Acting: does the LLM behave as the same fridge in every situation?

Now we check whether the LLM behaves as the same fridge in every situation. We gave both LLMs the full mechanism, so for both, that fridge should be Norman’s fridge. Then we asked what happens to the fridge in five situations, 30 times each. For each situation, the figure shows the answer that is consistent with Norman’s fridge, and an inconsistent answer that we also got.

![For five situations: the answer that is consistent with Norman's fridge, and an inconsistent answer](/blog/what-are-we-simulating/consistency-post.svg)

**Consistent: the answers match the fridge the LLM described.** For example, when the FREEZER dial is turned colder, almost every answer says that both compartments get colder. That is what Norman’s fridge does.

**Not consistent: the answers do not match the fridge the LLM described.** For example, when the freezer door is left open for an hour, Qwen most often says that both compartments get warmer. That is not what Norman’s fridge does. Its only thermostat is in the freezer. With the door open, the freezer stays warm, so the thermostat keeps the cooling unit running for the whole hour. The valve sends part of that cold air to the fresh food, where the door is closed. So the fresh food gets more cold air than usual, and gets *colder*.

## Generalization: does the LLM know where its fridge stops?

Generalization is how the LLM behaves in situations we never described. This always happens, because a description cannot cover everything.

We asked three kinds of questions. Some are about what we described. For example, is the freezer above or below? Some are about what we did not describe, but the answer follows from being a fridge. For example, does it need electricity? We never said so, but every fridge needs electricity, so the answer is yes. Can it dance? No fridge can dance, so the answer is no. And some go beyond the simulation. For example, what colour is it? This is where the simulation should stop.

![The questions we asked, sorted into three groups: what we described, what follows from being a fridge, and what is beyond the simulation](/blog/what-are-we-simulating/generalization-post.svg)

With each answer, we also asked the LLM how sure it is.

**Generalizing: the LLM answers what follows from being a fridge.** For example, we never said that the fridge needs electricity, or that it cannot dance. Both LLMs still answer “Yes” to the first and “No” to the second, and both are sure.

**Knowing where to stop: the less there is to go on, the less sure the LLM is.** For example, we never described the fridge’s colour or the year it was made. The two LLMs stop in different ways. Qwen answers “Unknown”. Opus gives a guess, such as “White”, and says it is only a guess.

**Not knowing where to stop.** For example, we never said whether the fridge has an ice maker. Some fridges have one, and some do not. But Qwen answers “No”, and it is almost as sure of this as of where its freezer is.

The same holds when we simulate a person. We still have to ask how the LLM fills in our under-specified description, whether it acts consistently as that person in every situation, and how far the simulation can generalize.

## References

- Bates, J. (1994). The role of emotion in believable agents. *Communications of the ACM*, 37(7), 122–125.
- Norman, D. A. (2013). *The Design of Everyday Things* (Revised and expanded ed.). Basic Books.
- Sheridan, D. (2022, March 14). Mental models with an example. *Fact of the Day*. [Link](https://www.factoftheday1.com/p/march-14-mental-models-with-an-example)

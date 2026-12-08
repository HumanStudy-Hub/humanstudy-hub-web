In social simulation, we often start by writing a character description for an agent: its job, personality, family, and experiences. The description can get very detailed, down to who its friends are and what it likes to do.

This approach rests on two premises:

- LLMs can detect subtle cues in implicit language.
- Once detected, LLMs can role-play the specification.

## Can implicit language control behavior?

For example, when we ask an LLM to role-play an economist, we may expect more than an economist’s way of speaking. We may also expect its decisions to be less influenced by framing. But if the prompt only says “economist,” the model is left to interpret what that should mean for its behavior.

We tested this using framing-effect questions. We gave agents three profiles—an ordinary person, an economist, and no character description—and had four models answer the same questions to see whether those expectations held.

They didn’t reliably hold. The same specification produced different behavior across models, and the differences between profiles didn’t consistently match our expectations. With Mistral, the three profiles behaved similarly. With DeepSeek, the economist was more susceptible to framing than the ordinary-person profile.

![CoBRA measures the behaviour of each agent and adjusts it, so that different models reach the same level.](/blog/cobra-implicit-language-calibrate.jpg "cover")

The character we describe does not automatically become the behavior we intend. The model takes part in defining it too.

How can we make agent behavior measurable and reproducible? We built CoBRA, a toolkit for quantitatively specifying and calibrating agent behavior. It gives agent specifications a clearer reference: a target level of behavior that we can measure and recalibrate when we change models.

## Turning behavior into a score

Suppose I need an agent that readily follows the crowd. How readily? What behavior should “a little conformist” and “very conformist” actually produce?

Classic social science experiments give us a starting point. In Asch’s conformity experiment, participants judge line lengths while others unanimously give a wrong answer. We can put agents in scenarios like this and have them respond on a Likert scale, from “strongly disagree” to “strongly agree,” indicating how much they would go along with the incorrect majority. Conformity then becomes a score we can measure and compare.

## The calibration loop

In CoBRA, researchers specify a target score, have the agent take the experiment, and see how far its score is from that target.

If it hasn’t reached the target, adjust the agent and measure again.

Specify a target → Measure → Adjust → Measure again.

![Adjusting the agent through the prompt, the activations or the parameters, until it reaches the target score.](/blog/cobra-closed-loop-adjust.jpg "cover")

This is CoBRA’s calibration loop. For the adjustment step, CoBRA provides control methods across all three spaces of a model: the prompt, its internal activations, and its parameters. But making a change does not mean calibration is complete. The next measurement tells us whether it worked, and by how much.

## What we reproduce

We don’t require different models to interpret the same description identically. Instead, we use the same experimental reference to calibrate each toward the target level of behavior.

That is what reproducibility means here: what we reproduce is the measured level of behavior. Calibration gives each model a mapping from control settings to scores, so reaching the same level again, on any model, means finding the matching setting.

After reaching the target, we run a different experiment that measures the same behavior, to check that the change carries over to other tasks rather than just fitting one set of questions.

## A closed loop

For me, the core of CoBRA is this closed-loop process: what the researcher specifies, what the agent actually does, and the gap between them can be measured and used to guide adjustments. Agent behavior becomes an experimental condition we can check, calibrate, and reuse.

## References

1. Xuan Liu, HaoYang Shang, and Haojian Jin. [CoBRA: Programming Cognitive Bias in Social Agents Using Classic Social Science Experiments](https://doi.org/10.1145/3772318.3790804). CHI 2026. DOI: 10.1145/3772318.3790804.
2. [CoBRA Project page](https://cobra.clawder.ai/).
3. [CoBRA Slides](https://xuanl17.github.io/cobra-presentation/).

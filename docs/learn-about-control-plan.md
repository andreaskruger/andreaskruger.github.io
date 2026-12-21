# Learn about control

Implementation plan, 21 December 2026. The first version is now implemented locally, including the requested curved approach animation, draggable waypoints, explicit removal controls, and continuous passage through intermediate waypoints. See [the implementation guide](learn-about-control.md) for the controls, measured checks, and model limitations. This document records the design rationale and updated targets. Publication is a separate action.

## Purpose and proposed scope

Add an interactive spacecraft exercise that makes the roles of sensors, feedback, inertia, and controller tuning visible. A visitor should be able to build a simple control system, draw a route, run it, observe a failure, and improve the result within a few minutes.

The welcome page gains a **Learn about control** link immediately to the right of **About me**. Clicking it starts a spacecraft emergence lasting about 3.5 seconds, followed by a zoom into a dedicated learning page. That page presents the spacecraft from outside, with a fixed camera, editable waypoints, configurable sensors and PID control, and both stationary and moving asteroids.

Use a fixed, angled view of a two-dimensional flight plane for the first version. Draw the spacecraft with depth, shading, and visible thrusters so it reads as an external third-person view. The spacecraft translates and rotates across the arena while the camera remains still. This is a proposed simplification of the spacecraft concept that makes tuning and waypoint placement understandable. Full three-dimensional flight, six-axis attitude control, orbital mechanics, and a following camera are outside the first version.

Keep the implementation within the site's current plain HTML, CSS, and JavaScript approach. Use Canvas 2D for the arena, SVG artwork for the spacecraft and entry sequence, and ordinary HTML controls. No production dependency, backend, account, or physics engine is proposed.

## Existing site and integration points

The repository already has a `docs/` directory, so this plan uses that convention instead of creating a separate `doc/` directory.

| Existing file | Verified behavior and planned integration |
| --- | --- |
| [index.html](../index.html) | The top-left `.site-nav` contains Project space and About me. Append the new link. The welcome light is inside `.presence svg .responsive-core .iris`, around SVG coordinates `(320, 320)`. |
| [welcome.js](../assets/js/welcome.js) | Animates the moons and pointer response, then initializes the existing portal. Add lightweight setup for the control entry. |
| [portal.js](../assets/js/portal.js) | Handles normal versus modified clicks, destination preloading, rasterized zooms, session passage markers, and return navigation. Coordinate the new sequence with its transition lock and cleanup. |
| [motion.js](../assets/js/motion.js) | Shares pause, reduced-motion, suspension, and visibility behavior. Its animation helper stops entirely under reduced motion, so it cannot directly serve as the simulation clock. |
| [site.css](../assets/css/site.css) | Provides the dark theme, lime and violet accents, focus styles, and responsive navigation. The third navigation item needs wrapping on narrow screens. |
| [build.mjs](../scripts/build.mjs) | Copies an explicit list of website directories into `dist/`. The learning route must be added to that list. |
| [content.test.mjs](../tests/content.test.mjs) | Its offline-build fixture also copies an explicit directory list. Update that fixture when adding the route. |

Create the route at `learn-control/index.html`. A real link to `learn-control/` gives direct navigation, opening in a new tab, browser history, and a useful destination when the cinematic cannot run. Keep the existing project-data importer independent of this static feature.

## Entry sequence and navigation

| Time after click | Visible behavior |
| --- | --- |
| 0 to 0.3 seconds | Keep the welcome composition and text in place. A tiny spacecraft becomes visible within the central light. Prepare the destination and artwork without blocking the link. |
| 0.3 to 3.5 seconds | The craft follows a smooth curved route through depth toward the observer. It turns along the projected trajectory and grows with perspective. The welcome scene stays behind it. |
| About 3.5 to 4.4 seconds | Zoom toward the craft, fading the welcome copy only now. Settle into the fixed arena angle. Preserve the header and avoid a blank frame at navigation. |
| On arrival | Reveal the controls and a short first instruction. The spacecraft and asteroids remain paused until Start. |

Position the entry craft using the light's actual screen coordinates, including its SVG and responsive transforms. Do not assume the light is in the center of the browser window. Share the same spacecraft artwork between the transition and arena so the handoff looks continuous.

Implement the sequence in a small `control-entry.js` module. Coordinate with the existing portal through a narrowly scoped shared transition guard rather than creating competing click handlers. Suspend expensive welcome effects during the zoom and use composited transforms or a single snapshot, following the existing portal's rendering approach.

Include **Skip animation** and an Escape shortcut. These go directly to the learning page. Paused motion and reduced motion also skip the cinematic. Modified clicks retain normal browser behavior. Repeated clicks cannot create multiple overlays or navigation attempts. Another navigation choice cancels the entry cleanly before following that link.

Use an optional, one-use session marker for animated arrival. Direct visits, reloads, missing storage, image failures, and interrupted animations must reveal a usable learning page immediately. Clean up animation frames, overlays, event listeners, and temporary styles on cancellation and browser back/forward restoration. Provide **Back into space** in the upper-left corner of the learning page without requiring the long cinematic in reverse.

## Learning page and interactions

Give most of the viewport to the arena. Put a compact configuration panel beside it on desktop and below it on narrow screens. Keep the controls outside the collision area. Reuse the site's typography, spacing, muted surfaces, and restrained accent colors.

The initial configuration has no sensors and no controller. Offer a ready-made route and a **Guided example** shortcut so a visitor can see a useful result without first placing several waypoints. The assembled system should be visible as connected blocks, with missing feedback represented by a broken connection.

| Control or display | Behavior |
| --- | --- |
| Add sensors | Add an IMU or navigation reference. Show what each measures, its readings, and whether it is supplying valid data. Expand noise, bias, rate, and delay settings only when requested. |
| Add controller | Add PID control. Expose P, I, and D with short explanations, presets, and a clear open-loop or feedback status. |
| Add path | Enter waypoint editing. Click or tap the plane to place points, drag an existing point to move it, and show a preview of the curved commanded route. Provide Remove waypoint for the selected point and Remove all waypoints beside the arena. |
| Waypoint list | Select, move, reorder, or remove waypoints without relying on pointer precision. Provide coordinate fields, Undo, Remove all waypoints, and Load example. |
| Spacecraft | Adjust mass and thrust. Keep moment of inertia and actuator response under Advanced. Show units and physical consequences. |
| Start, Pause, Resume, Reset | Start only with a valid route. Pause freezes craft, hazards, sensors, controller memory, and simulation time together. Reset preserves the configured experiment. |
| View options | Toggle the intended route, actual trail, estimated trail, velocity arrow, thrust arrows, and sensor readings. |
| Run comparison | Retain the previous run's trail and metrics, then replay the same scenario after changing one setting. |

Path editing uses the inverse of the arena's drawing transform. Letterboxing, CSS scaling, device pixel ratio, and the angled view must not change the stored world coordinates. Ignore clicks on controls and outside the flight plane. Permit a practical maximum such as 12 waypoints and reject coincident points with a clear message.

Warn when a route crosses a stationary asteroid, but allow it to run after the warning so collisions can be explored. Moving obstacles make timing relevant. The first release does not automatically repair the route or add obstacle avoidance.

Allow PID gains to change while running and mark each change on the plot. Pause before editing the route, sensor setup, spacecraft properties, or scenario, then require Reset to apply that new experiment from a reproducible initial state. Never silently teleport the running craft to accommodate an edit.

## Experiments and teaching sequence

Each lesson changes one main factor and explains the observed result. Include a short connection to a ground robot, drone, boat, or robot joint, while making clear that gravity and contact forces differ between those systems.

| Experiment | Visitor action | Intended observation |
| --- | --- | --- |
| Motion needs braking | Run without a controller | After a brief launch impulse, the craft keeps moving. Turning off thrust does not stop it. |
| A command cannot observe | Add PID but leave sensors absent; run the disturbance example | The craft executes a planned open-loop maneuver and cannot correct an unexpected push. |
| Measurements need control | Add sensors but remove the controller | Readings change, but measurement alone does not steer or brake the craft. |
| Feedback can correct | Add the navigation reference and PID | The craft observes the deviation and commands corrective thrust. |
| Tune the response | Increase P, reduce D, then restore D | A weak response becomes faster, then overshoots or oscillates. D can provide damping. |
| Remove a persistent offset | Apply a small constant disturbance and increase I gradually | Integral action helps correct a persistent offset. Excessive I can worsen the transient response. |
| Sensors have limits | Compare IMU alone with IMU plus a navigation reference | The estimated and actual trails diverge with inertial drift; an external reference limits the position error. |
| Dynamics matter | Increase mass while keeping the same controller settings and thrust | Acceleration, braking distance, and tracking change. |
| Tracking is not planning | Draw a path through an asteroid | Even well-tuned tracking can collide when the route is unsafe. |

Treat the P, I, and D descriptions as tendencies to demonstrate on this model, not universal promises for every machine. The [University of Michigan PID tutorial](https://ctms.engin.umich.edu/CTMS/index.php?example=Introduction&section=ControlPID) provides the supporting explanation of response speed, damping, and persistent error.

Do not deliberately corrupt open-loop commands or change the physics to make a lesson fail. Open-loop control can follow a predictable maneuver with an accurate model. Use an explicitly labeled disturbance or model mismatch to demonstrate why feedback is useful, and apply that same disturbance to every comparison run.

## Spacecraft dynamics and timing

Model planar rigid-body motion with position `(x, y)`, velocity `(vx, vy)`, heading `theta`, and angular velocity `omega`. Use meters, seconds, kilograms, newtons, and radians internally. Display angles in degrees where helpful.

```text
world force = rotate(actual body thrust, actual heading) + disturbance force
acceleration = world force / mass
angular acceleration = (actual thruster torque + disturbance torque) / inertia
velocity += acceleration * dt
position += velocity * dt
angular velocity += angular acceleration * dt
heading += angular velocity * dt
```

Use semi-implicit Euler integration at a fixed timestep. Apply bounded thrust, bounded torque, and a small actuator lag before updating motion. Keep the craft's velocity and heading independent, so turning the nose does not instantly redirect existing momentum.

Represent forward, reverse, and lateral reaction thrusters, plus a pair producing rotation. This gives an approachable first controller while retaining real translation and rotational inertia. Animate the thrusters from the applied actuator commands. A later challenge can restrict lateral thrust and require stronger coupling between heading and travel direction.

| Proposed starting setting | Value |
| --- | --- |
| Flight area | 120 by 80 m |
| Craft mass | 500 kg |
| Moment of inertia | 1,600 kg m² |
| Maximum combined translational thrust | 1,500 N |
| Maximum turning torque | 600 N m |
| Actuator response time | 0.15 s |
| Planned route speed | At most 4 m/s |
| Planned route acceleration | At most 1 m/s², leaving correction authority |
| Physics update | 120 Hz |
| Controller and IMU updates | 60 Hz |
| Navigation reference | 10 Hz |
| Numeric readouts and plots | About 10 Hz, independent of drawing |

These are proposed simulation values, not specifications for a real spacecraft or verified tuning. Calibrate them together during the first implementation stage. Scale inertia with mass for a fixed craft shape unless the visitor explicitly overrides it under Advanced.

Use the label **Mass**, since weight depends on gravity. The initial local-space model has no gravity or aerodynamic drag. Braking comes from thrust, including controller-generated thrust. Do not add hidden friction or velocity snapping to make a preset succeed. Explain this simplification beside the spacecraft settings.

Advance physics from an accumulator and use `requestAnimationFrame` only for drawing. Bound catch-up work, for example to 12 physics steps per frame, and report sustained slow simulation rather than allowing an unlimited catch-up loop. Keep sensor sampling, controller execution, and hazard motion on simulation time. Pause on a hidden tab and require Resume on return, with no elapsed-time jump.

Fit the complete arena into a fixed oblique projection. Do not track the moving spacecraft, rotate the camera with its heading, or change zoom during a run. Pause on a major resize, recompute only the display transform, and keep physical positions unchanged. Leaving the world boundary ends the attempt with **Left the training area**, rather than silently clamping or wrapping the craft.

## Sensors and the feedback boundary

Keep the simulator's true state separate from the craft's estimated state. Sensor simulation, collision detection, rendering, and evaluation may inspect true state. The navigation and controller modules receive only timestamped sensor readings, an initial launch-state assumption, configuration, and the planned reference.

An IMU measures acceleration and angular rate. Estimating position requires integration and initial conditions, and measurement errors accumulate into drift. It does not directly supply perfect position or heading. This distinction follows [VectorNav's inertial navigation explanation](https://www.vectornav.com/resources/detail/what-is-an-inertial-navigation-system).

| Available configuration | Data available to control | Expected limitation |
| --- | --- | --- |
| No sensors | Initial launch assumptions and the timed command plan | No correction based on actual motion. |
| IMU | Body-frame acceleration and yaw rate, integrated into an estimated state | Position, velocity, and heading drift with bias and noise. |
| Navigation reference | Noisy position and heading fixes from a simplified known-landmark tracker | Slower updates and delay; velocity and angular rate must be estimated from successive fixes. |
| IMU and navigation reference | Fast inertial propagation corrected by external fixes | Better practical tracking, with remaining noise and finite response time. |

Call the external sensor **Navigation reference**, with explanatory text such as “A camera tracking known landmarks.” It is an educational pose-measurement model, not an implementation of image processing or an assumption that GPS works everywhere in space. Include position and heading in its contract so body-thruster steering has an explicit attitude reference.

Start the estimator from a documented known launch pose and rest condition. With the IMU, rotate measured acceleration using estimated heading, then integrate velocity and position. With the reference alone, use filtered position and heading differences to estimate rates. With both, use simple complementary corrections rather than introducing a full Kalman filter in the first version.

Every reading includes sample time, delivery time, units, and validity. Model sampling, bounded noise, bias, and a delivery queue separately. Account for measurement age when applying delayed fixes. Expose conservative defaults and a **Sensor drift** preset with clearly labeled stronger bias. Use separate seeded random streams for physical disturbances and each sensor so adding a sensor cannot change the asteroid motion or disturbance sequence.

Declare data stale after a documented number of missed updates. Continue inertial estimation while an IMU remains valid; when all measurements are lost, show **Feedback unavailable**, stop accumulating integral error, and suspend feedback corrections. Use the existing planned feedforward command until the visitor pauses or resets. The controller must never recover by reading true state.

## Reference generation and controller behavior

```mermaid
flowchart LR
    W[Waypoints] --> R[Timed reference]
    R --> C[PID and feedforward]
    C --> A[Thruster commands and limits]
    A --> P[Spacecraft dynamics]
    D[Disturbances] --> P
    P --> S[Selected sensors]
    S --> E[State estimate]
    E --> C
    P --> V[Actual trail and evaluation]
    E --> V
```

The actual trail and evaluation are an observer view for the learner. They are not a feedback connection into the controller.

Generate a bounded-speed, bounded-acceleration curve through every ordered waypoint. Maintain continuous velocity and acceleration with nonzero speed at intermediate waypoints, then brake to rest only at the final point. Provide reference position, velocity, acceleration, and heading. Sharp reversals require curved turnarounds; show the same curve in the preview and obstacle warnings. Make turn-rate demands feasible for the nominal craft. Use this same reference and feedforward plan in open-loop and feedback comparisons.

The nominal model uses the baseline spacecraft parameters. Changing the actual craft mass or thrust does not silently retune the controller or regenerate a perfectly compensating model. Expose any later **Update model** action explicitly.

| Assembly | Start behavior |
| --- | --- |
| No controller, with or without sensors | Apply the same short launch impulse, then coast. Explain that the route is only a target until a controller is installed. |
| PID installed, no sensors | Execute the nominal timed feedforward maneuver. Label it **Open loop: no sensor feedback**. PID correction terms are inactive, so disable their sliders with an explanation. |
| PID installed, valid sensors | Add PID corrections based on the estimated state to the feedforward maneuver. Display the active feedback source. |

Use a pair of planar position controllers and an attitude controller. For each translation axis, the proposed control law is:

```text
position error = reference position - estimated position
integrated error += position error * controller dt
force request = nominal mass * reference acceleration
              + Kp * position error
              + Ki * integrated error
              + Kd * (reference velocity - filtered estimated velocity)
```

Transform the requested world force into body thruster commands using estimated heading. The physics model applies those commands using actual heading, so heading-estimation errors have a real consequence. The attitude controller uses wrapped heading error and estimated angular velocity to command torque. Start with a visible, fixed attitude preset while the visitor learns translation gains; expose attitude gains under Advanced.

Use smooth references and filtered estimated rates rather than differentiating abrupt pointer clicks. Set integral action to zero in the initial tuning lesson. Limit output and implement anti-windup based on known command saturation after combining feedforward and feedback. Do not use hidden true force measurements for anti-windup. [MathWorks' anti-windup example](https://www.mathworks.com/help/simulink/slref/anti-windup-control-using-a-pid-controller.html) explains why actuator limits require this treatment, including when feedforward is present.

Reset integrators, derivative/filter history, estimator state, and sensor queues for a new attempt. Preserve them on Pause. Apply live gain changes without restarting the run, handle integral-gain changes without a large stored-output jump, and mark the change in telemetry.

Make the primary tuning interface understandable:

- **P · Correct position** controls how strongly the craft reacts to position error.
- **D · Dampen motion** controls velocity-error correction and braking near the target.
- **I · Correct lasting offset** addresses persistent error and starts at zero.

Display sliders relative to a calibrated baseline, with the actual coefficients and units available in Advanced. Provide **Balanced**, **Sluggish**, **Oscillating**, and **Too much integral** presets. Keep a broad usable region around Balanced, while allowing visibly poor settings at the extremes. Validate those names against measured runs before shipping them.

At the final waypoint, keep commanding a stationary reference. The onboard completion condition uses estimated position and speed for a short dwell, with an attempt timeout. The observer separately checks actual arrival. If drift makes the craft believe it has arrived while it is visibly displaced, show both facts. Never use ground-truth arrival to secretly improve control.

## Asteroids, collisions, and recovery

Begin with a small deterministic field, for example four stationary asteroids and two slowly moving ones. Use generous clear space around launch and the tutorial route. Run hazard motion from the same clock as the craft and reset it to the same phase on each attempt.

Use simple circular collision bodies, with their optional outlines available for explanation. Check the swept relative motion of the craft and moving asteroids across each physics step so fast motion cannot pass through an obstacle between samples. Ensure the rendered sizes and collision radii agree. Ignore decorative depth when determining collision in the flight plane.

On collision, record the impact location, speed, active target, recent trail, and settings. Immediately reset the craft, sensors, controller, route clock, and hazard positions to the starting state, then remain paused. Preserve the selected sensors, gains, route, and the last attempt's trace.

Show a small nonmodal message such as “Collision at 2.4 m/s. The craft has reset. Adjust the route or controller, then press Start.” Offer **Show impact** and **Dismiss**. Announce the event once to assistive technology without stealing focus. Do not automatically restart or trigger repeated popups.

Explain failures from measured evidence. A route through an obstacle is a planning problem; large deviation from a safe route can be a tracking problem. Avoid claiming every collision means the PID is poorly tuned. An IMU observes the craft's motion, not nearby asteroids. A range sensor and avoidance planner can be a later, separate lesson.

## Feedback, accessibility, and performance

Keep the visual explanation close to the craft. Draw a solid actual trail, a dashed estimated trail, numbered waypoints, a velocity arrow, and applied-thrust arrows with a legend. Label actual state **Observer view** and estimated state **What the craft believes**. Combine labels and line styles with color.

Show compact plots for position error, speed, and thrust, plus final distance error, route cross-track error, completion time, peak overshoot, and time at actuator limits. Calculate observer metrics from true state, and label them accordingly. Keep logs bounded, for example to a three-minute ring buffer, and preserve the previous attempt for comparison. Mark disturbances, gain changes, and collisions on the same timeline.

Provide a short **How this relates to robotics** explanation. An encoder can measure a joint angle, a PID can command motor torque, and joint inertia still affects stopping. A drone additionally needs gravity compensation and multi-axis attitude control. The transferable structure is measurement, estimation, error correction, actuation, and physical response.

Support keyboard operation for every configuration control and waypoint action. Keep simulation shortcuts scoped to the focused arena, and do not intercept typing or native slider keys. Give touch controls adequate targets and keep page scrolling available outside the arena. When Canvas is unavailable, show the explanations, control-loop diagram as text, and a clear simulation-unavailable message.

Use the existing global motion preference for decorative effects and the cinematic. The simulation has its own explicit run state. Global Pause motion must also pause an active simulation. Under reduced motion, enter with no zoom, hide nonessential effects, and default to **Step 0.1 s**; offer an explicit **Run simulation** action for visitors who choose continuous essential motion. Do not automatically start physics on arrival or silently change their saved motion preference. Add a read-only preference accessor to `motion.js` only if needed to distinguish these states without changing existing pages.

Scale drawing resolution to a capped device pixel ratio, cache static artwork, and bound particles and trails. Load simulation modules and assets on the learning route, with optional hover/focus preloading. The home page must not start a simulation loop or download a large scene bundle at rest. Aim for smooth desktop animation and usable mobile performance, then measure on actual devices before choosing a final budget.

## Implementation structure and stages

Keep physics and control independent of the DOM so the learning claims can be verified without a browser. Use small modules with direct data contracts, not a general-purpose simulation framework.

| Proposed file or change | Responsibility |
| --- | --- |
| `learn-control/index.html` | Accessible page structure, controls, descriptions, and fallbacks. |
| `assets/css/control.css` | Arena layout, sensor/controller cards, plots, and responsive behavior. |
| `assets/js/control-entry.js` | Welcome spacecraft emergence and handoff. |
| `assets/js/control.js` | Page setup, run states, configuration, and cleanup. |
| `assets/js/control/simulation.js` | Fixed-step physics, actuators, disturbances, hazards, and collision events. |
| `assets/js/control/sensors.js` | Deterministic measurement sampling and delivery. |
| `assets/js/control/estimator.js` | Initial assumptions, inertial integration, reference corrections, and validity. |
| `assets/js/control/controller.js` | PID state, feedforward, saturation handling, and body commands. |
| `assets/js/control/path.js` | Waypoint validation, timed references, and nominal command planning. |
| `assets/js/control/renderer.js` | Fixed projection, artwork, trails, overlays, and pointer conversion. |
| `assets/js/control/scenarios.js` | Versioned lesson settings, deterministic seeds, and calibrated presets. |
| `assets/images/control/` | Shared spacecraft and asteroid SVG artwork. |
| `tests/control-*.test.mjs` | Numerical behavior, feedback boundaries, timing, reset, and route packaging. |
| Existing navigation, portal, motion, and build files | Small integration changes described above, plus README documentation. |

Represent run state explicitly as configuring, running, paused, completed, or reset-after-collision. Keep the cinematic state separate. Reset and exit must dispose of active work and restore a predictable state.

1. **Prove the learning model.** Implement headless dynamics, timed references, sensing, estimation, and PID. Calibrate Balanced and bad-tuning examples against the same seeded disturbances. Exit when the claimed differences appear without hidden feedback or altered physics.
2. **Build the direct learning route.** Add the fixed camera, craft, configuration cards, waypoint editor, and run controls. Add the build directory and update the build-test fixture in the same change. Exit when the exercise works through a direct URL in an offline build.
3. **Make failures understandable.** Add both kinds of asteroid, swept collision checks, automatic reset, telemetry, previous-run comparison, and the guided experiments. Exit when a visitor can identify and improve an unsuccessful attempt.
4. **Connect the welcome animation.** Append the navigation link, add the 3.5-second emergence and subsequent zoom, and handle skip, motion preferences, slow loads, and back/forward navigation. Exit when both animated and ordinary navigation reliably reach the same usable page.
5. **Validate and document.** Check keyboard and touch flows, narrow layouts, performance, scientific wording, regression behavior, and shipped assets. Document how to edit lesson settings and run the numerical checks. Publication remains a separate action from this planning task.

## Verification and acceptance criteria

Use the existing Node test runner for consequential numerical behavior. Do not replace these checks with tests that merely assert implementation details.

- In zero force and zero torque, linear and angular velocity remain constant. Doubling mass halves acceleration under the same force; doubling inertia halves angular acceleration under the same torque.
- Simulated runs at different render rates agree for the same fixed-step schedule. Pause and a hidden tab introduce no physics, sensor, or hazard time jump.
- Open-loop actuator commands are unchanged when hidden true state is perturbed. Feedback changes only after a corresponding sensor observation is delivered. Changing true state while supplying identical sensor packets cannot change controller output.
- IMU bias produces estimation drift. Adding external fixes reduces long-term position error in the configured lesson. Sampling, latency, angle wrapping, stale data, and sensor-loss behavior are covered.
- Thruster commands remain within limits, integrator growth is controlled under saturation, and extreme allowed gains cannot produce non-finite states. Test visible failure states as well as successful tracking.
- Swept collisions catch a craft crossing a stationary obstacle and an obstacle crossing a craft between updates. Reset clears dynamic state and preserves the experiment and last-run evidence.
- Path editing round-trips between world and display coordinates after resizing. Invalid routes and out-of-arena clicks are handled consistently.
- The offline build includes `learn-control/index.html` and every required asset. The direct URL, ordinary navigation, and existing Project space and About me transitions still work.

Set provisional numerical goals for the default three-waypoint lesson. With Balanced and the recommended sensor combination, aim for less than 2 m RMS position-reference error, final error below 1.5 m, and speed below 0.3 m/s for one second at arrival. Under the same labeled disturbance, aim for at least a threefold reduction in RMS error relative to open loop, and a clearly visible difference between Balanced and Oscillating. Choose a safe tutorial route so collision does not truncate these comparisons. Confirm these targets with the model before presenting them as guaranteed behavior.

Check that nearby settings, for example P and D within 20 percent of Balanced, remain usable in the beginner scenario. Have a new learner attempt recovery using the descriptions and a few slider changes. Adjust the model, slider ranges, or explanation if success requires unexplained precision.

During implementation, run `npm.cmd test`, `npm.cmd run build:offline`, and inspect the built page through `npm.cmd run preview`. Include manual browser checks for the cinematic, reduced motion, global pause, keyboard focus, touch input, slow asset loading, storage failure, and browser back/forward. A document-only planning change does not require rebuilding the site.

The first release is complete when the requested entry animation, fixed external view, sensor/controller assembly, clickable waypoints, meaningful tuning, physical inertia, both asteroid types, and collision reset all work together. The main assumptions to revisit after the prototype are the planar visual approach and the novice-friendly reaction-thruster model. Full 3D flight, autonomous avoidance, more controller types, and robotics-specific vehicle models are follow-up work.

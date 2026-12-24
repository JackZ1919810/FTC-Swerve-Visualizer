# The simulation

Every loop, the page does what the robot does: read the pose, run `update()` and `isDone()` of the current command, turn
the result into module states, and send powers to eight motors and servos. That part is the same math as the Java code.

What those powers do to the robot is a model: a rigid robot on four steered wheels with limited grip. Five numbers
describe your robot, under **Robot > Simulation**. They start as estimates.

## Match it to your robot

Measure the first three, then adjust the drive response until a real drive and the simulated one agree.

| Number | How to get it |
|---|---|
| Loop time | `Loop (ms)` on FTC Dashboard while an auto runs |
| Module turning speed | Lift the robot, give one steering servo full power and count how often the module turns in 10 s. Turns x 36 = °/s |
| Reached at servo power | Lower that power until the module gets clearly slower |
| Drive response | Drive a straight 48 in path on the robot. If the robot takes longer or runs further past the end than the simulation, raise it |
| Tire grip | Rarely matters at the accelerations of a path. To estimate it, cut the power at speed v (m/s) and measure the distance d (m) until the robot stands: v² / (2 d) |

**File > Save simulated run as CSV** gives you pose and speed for every loop, to compare with a log of the robot.

Then press **Use for new autos** in the Robot dialog, and share the file from **File > Save file** with your team. The
robot is part of it.

## What it leaves out

- Odometry errors: the simulated robot always knows exactly where it is.
- A battery that gets weaker, game pieces on the floor, other robots.
- Obstacles don't stop the simulated robot, only the walls do. Collisions are listed as problems.
- With NextFTC 2, every command ends one loop later than shown.

## Things you may notice in FollowPath

**It runs past the end of a path and comes back.** With the default numbers this is about 2 in with `PATH_SLOW` and 7 to
9 in with the faster presets. The braking curve already uses the full `maxAccel`, and the command may not slow down faster
than `maxAccel` either. So the time the wheels need to react (the drive response) can't be made up again.

- In your auto: a lower maximum speed helps, a lower acceleration hardly does. `PIDToPosition` stops within 1 in.
- In the code: if `FollowPath` plans its braking with half of `maxAccel` (two lines in `update()`), the simulated robot
  stops within about 1 in, and the drives get faster because it doesn't have to come back. Not tried on a robot yet.

**It can get stuck where a path turns straight back.** `FollowPath` looks for the closest point on the current and the
next segment. If the way back lies exactly on the way there, both are equally close and it stays with the current one.
The page warns about this. Move the waypoint a little to the side, or right-click it and start a new path there.

**Turns of about 180° can go either way.** Both controllers take the short way from the measured heading, so a small
error decides. A waypoint with a heading in between makes it clear.

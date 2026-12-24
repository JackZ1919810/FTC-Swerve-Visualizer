package org.firstinspires.ftc.teamcode.commands;

import com.pedropathing.ivy.CommandBuilder;
import org.firstinspires.ftc.teamcode.constants.DrivetrainConstants;
import org.firstinspires.ftc.teamcode.swerve.SwerveDrivetrain;
import org.firstinspires.ftc.teamcode.util.ChassisSpeeds;
import org.firstinspires.ftc.teamcode.util.DrivetrainPIDController;
import org.firstinspires.ftc.teamcode.util.PIDController;
import org.firstinspires.ftc.teamcode.util.Path;
import org.firstinspires.ftc.teamcode.util.Pose2d;
import org.firstinspires.ftc.teamcode.util.Translation2d;

/**
 * Pure pursuit through every waypoint, then settles on the last.
 * Aims PATH_LOOKAHEAD ahead; within PATH_HANDOFF the drivetrain PID takes over.
 * Limits: the given PathConstraints, or the global PATH_ values.
 */
public class FollowPath extends CommandBuilder {
    private static final double DIRECTION_MIN_SPEED = 0.05;   // m/s, below = no direction

    private final SwerveDrivetrain drivetrain;
    private final DrivetrainConstants.PathConstraints constraints;   // null = global PATH_ values
    private final Pose2d[] waypoints;
    private final DrivetrainPIDController finalPID =
            new DrivetrainPIDController(DrivetrainConstants.autoPIDConstants);
    private final PIDController headingPID;

    private Path path;
    private double s;              // progress along the path (m), never decreases
    private int segment;
    private boolean finalPhase;    // final PID in control
    private boolean arrived;       // worked out in follow(), because Ivy asks for it before the first follow()
    private double lastVx, lastVy; // last commanded field velocity
    private long lastNanos;

    public FollowPath(SwerveDrivetrain drivetrain, Pose2d... waypoints) {
        this(drivetrain, (DrivetrainConstants.PathConstraints) null, waypoints);
    }

    public FollowPath(SwerveDrivetrain drivetrain, DrivetrainConstants.PathConstraints constraints,
                      Pose2d... waypoints) {
        this.drivetrain = drivetrain;
        this.constraints = constraints;
        this.waypoints = waypoints;
        DrivetrainConstants.PIDCoefficients rot = DrivetrainConstants.autoPIDConstants.rotationCoefficients;
        this.headingPID = new PIDController(rot.kP, rot.kI, rot.kD);
        this.headingPID.enableContinuousInput(-Math.PI, Math.PI);
        requiring(drivetrain);
        setStart(this::begin);
        setExecute(this::follow);
        setDone(() -> arrived);
        setEnd(reason -> release());
    }

    private void begin() {
        // waypoint 0 = actual pose
        Pose2d[] all = new Pose2d[waypoints.length + 1];
        all[0] = drivetrain.getPose();
        System.arraycopy(waypoints, 0, all, 1, waypoints.length);
        path = new Path(all);

        s = 0;
        segment = 0;
        finalPhase = path.numSegments() == 0;
        arrived = false;
        lastVx = 0;
        lastVy = 0;
        lastNanos = System.nanoTime();
        finalPID.reset();
        headingPID.reset();
    }

    private void follow() {
        long now = System.nanoTime();
        double dt = Math.min((now - lastNanos) / 1e9, 0.05);   // cap after a slow loop
        lastNanos = now;

        Pose2d pose = drivetrain.getPose();
        Translation2d robot = new Translation2d(pose.x, pose.y);

        // 1. progress (forward only)
        Path.Projection pr = path.projection(robot, segment);
        if (pr.s > s) {
            s = pr.s;
            segment = pr.segment;
        }
        double remaining = path.getTotalLength() - s;
        if (remaining <= DrivetrainConstants.PATH_HANDOFF) finalPhase = true;

        double vx, vy, omega;
        Translation2d target;
        if (!finalPhase) {
            // 2. lookahead point
            target = path.pointAt(s + lookahead());
            Translation2d toTarget = target.minus(robot);
            double dist = toTarget.getNorm();

            // 3. cruise, capped by stopping distance
            double speed = Math.min(maxSpeed(), Math.sqrt(2 * maxAccel() * remaining));
            vx = dist > 1e-6 ? toTarget.getX() / dist * speed : 0;
            vy = dist > 1e-6 ? toTarget.getY() / dist * speed : 0;

            // 4. heading from the waypoints
            headingPID.setSetpoint(path.headingAt(s));
            omega = headingPID.calculate(pose.heading.getRadians());
        } else {
            // 5. final PID, capped so it never speeds up at handoff
            Pose2d end = path.getEnd();
            target = new Translation2d(end.x, end.y);
            ChassisSpeeds pid = finalPID.calculate(pose, end);
            double cap = Math.sqrt(2 * maxAccel() * robot.getDistance(target));
            double mag = Math.hypot(pid.vxMetersPerSecond, pid.vyMetersPerSecond);
            double scale = mag > cap ? cap / mag : 1.0;
            vx = pid.vxMetersPerSecond * scale;
            vy = pid.vyMetersPerSecond * scale;
            omega = pid.omegaRadiansPerSecond;
        }

        // 6. accel limit
        double dvx = vx - lastVx;
        double dvy = vy - lastVy;
        double lastSpeed = Math.hypot(lastVx, lastVy);
        if (lastSpeed > DIRECTION_MIN_SPEED) {
            // separate along (speed) and sideways (turning) limits
            double ux = lastVx / lastSpeed;
            double uy = lastVy / lastSpeed;
            double maxAlong = maxAccel() * dt;
            double maxSide = turnAccel() * dt;
            double along = clip(dvx * ux + dvy * uy, maxAlong);
            double side = clip(-dvx * uy + dvy * ux, maxSide);
            dvx = along * ux - side * uy;
            dvy = along * uy + side * ux;
        } else {
            // nearly stopped: limit the whole change
            double dv = Math.hypot(dvx, dvy);
            double maxDv = maxAccel() * dt;
            if (dv > maxDv) {
                dvx *= maxDv / dv;
                dvy *= maxDv / dv;
            }
        }
        lastVx += dvx;
        lastVy += dvy;

        drivetrain.driveFieldCentric(new ChassisSpeeds(lastVx, lastVy, omega));
        drivetrain.setPathOverlay(path, target, pr.distance);   // Dashboard drawing
        arrived = finalPhase && settled();
    }

    private boolean settled() {
        ChassisSpeeds v = drivetrain.getFieldVelocity();
        return finalPID.atPosition()
                && Math.hypot(v.vxMetersPerSecond, v.vyMetersPerSecond) < DrivetrainConstants.SETTLE_SPEED
                && Math.abs(v.omegaRadiansPerSecond) < DrivetrainConstants.SETTLE_TURN_RATE;
    }

    private void release() {
        drivetrain.drive(new ChassisSpeeds(0, 0, 0));
        drivetrain.setPathOverlay(null, null, 0);
    }

    // limits, read every loop (live Dashboard edits)

    private double maxSpeed() {
        return constraints != null ? constraints.maxSpeed : DrivetrainConstants.PATH_MAX_SPEED;
    }

    private double lookahead() {
        return constraints != null ? constraints.lookahead : DrivetrainConstants.PATH_LOOKAHEAD;
    }

    private double maxAccel() {
        return constraints != null ? constraints.maxAccel : DrivetrainConstants.PATH_MAX_ACCEL;
    }

    private double turnAccel() {
        return constraints != null ? constraints.turnAccel : DrivetrainConstants.PATH_TURN_ACCEL;
    }

    private static double clip(double value, double max) {
        return Math.max(-max, Math.min(max, value));
    }
}

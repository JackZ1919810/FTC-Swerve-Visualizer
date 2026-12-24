package org.firstinspires.ftc.teamcode.swerve;

import com.acmerobotics.dashboard.FtcDashboard;
import com.acmerobotics.dashboard.canvas.Canvas;
import com.acmerobotics.dashboard.telemetry.TelemetryPacket;
import com.pedropathing.ivy.Command;
import com.qualcomm.hardware.lynx.LynxI2cDeviceSynch;
import com.qualcomm.hardware.sparkfun.SparkFunOTOS;
import com.qualcomm.robotcore.hardware.HardwareMap;
import com.qualcomm.robotcore.hardware.I2cDeviceSynchImplOnSimple;
import com.qualcomm.robotcore.hardware.I2cDeviceSynchSimple;
import dev.nextftc.robot.Mechanism;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;
import org.firstinspires.ftc.teamcode.constants.DrivetrainConstants;
import org.firstinspires.ftc.teamcode.util.ChassisSpeeds;
import org.firstinspires.ftc.teamcode.util.Path;
import org.firstinspires.ftc.teamcode.util.Pose2d;
import org.firstinspires.ftc.teamcode.util.Rotation2d;
import org.firstinspires.ftc.teamcode.util.SwerveDriveKinematics;
import org.firstinspires.ftc.teamcode.util.SwerveModuleState;
import org.firstinspires.ftc.teamcode.util.Translation2d;

/** The Robot object lives longer than one OpMode, so initialize() starts everything over. */
public class SwerveDrivetrain implements Mechanism {
    private SwerveModule leftFront, rightFront, leftRear, rightRear;
    private final SparkFunOTOS.Pose2D otosPos = new SparkFunOTOS.Pose2D();
    private final SparkFunOTOS.Pose2D otosVel = new SparkFunOTOS.Pose2D();
    private final SparkFunOTOS.Pose2D otosAcc = new SparkFunOTOS.Pose2D();
    private ChassisSpeeds fieldVelocity = new ChassisSpeeds();

    private SwerveDriveKinematics kinematics;
    private Command defaultCommand;
    private SparkFunOTOS otos;
    private boolean isInitialized = false;
    private Pose2d pose = new Pose2d(0,0,0);
    private boolean poseKnown = false;                       // set by setPose
    private Rotation2d driverForward = new Rotation2d(0);    // driver's "forward", field heading
    private Path overlayPath;
    private Translation2d overlayTarget;
    private double overlayCrossTrack;

    // Loop speed
    private static final double LOOP_FILTER = 0.1;   // 0..1 smoothing of the loop time, lower = smoother
    private long lastLoopNs = 0;
    private double loopMs = Double.NaN;
    private long lastDashboardNs = 0;
    private String otosBusSpeed = "not set";

    private SwerveModuleState[] lastDesiredStates = new SwerveModuleState[] {
            new SwerveModuleState(), new SwerveModuleState(), new SwerveModuleState(), new SwerveModuleState()
    };

    @Override
    public Command getDefaultCommand() {
        return defaultCommand != null ? defaultCommand : infinite(() -> {});
    }

    /** After initialize() and before START. */
    public void setDefaultCommand(Command command) {
        this.defaultCommand = command;
    }

    /** Call this in the constructor of every OpMode that drives. */
    public void initialize(HardwareMap hardwareMap) {
        defaultCommand = null;
        poseKnown = false;
        driverForward = new Rotation2d(0);
        lastLoopNs = 0;
        setPathOverlay(null, null, 0);
        kinematics = new SwerveDriveKinematics(
                DrivetrainConstants.LEFT_FRONT_LOCATION,
                DrivetrainConstants.RIGHT_FRONT_LOCATION,
                DrivetrainConstants.LEFT_REAR_LOCATION,
                DrivetrainConstants.RIGHT_REAR_LOCATION
        );
        leftFront = new SwerveModule();
        rightFront = new SwerveModule();
        leftRear = new SwerveModule();
        rightRear = new SwerveModule();

        leftFront.init(hardwareMap, "motorLF", "servoLF", "encoderLF", DrivetrainConstants.LEFT_FRONT_OFFSET);
        leftFront.setPID(DrivetrainConstants.STEER_P, DrivetrainConstants.STEER_I, DrivetrainConstants.STEER_D);
        rightFront.init(hardwareMap, "motorRF", "servoRF", "encoderRF", DrivetrainConstants.RIGHT_FRONT_OFFSET);
        rightFront.setPID(DrivetrainConstants.STEER_P, DrivetrainConstants.STEER_I, DrivetrainConstants.STEER_D);
        leftRear.init(hardwareMap, "motorLR", "servoLR", "encoderLR", DrivetrainConstants.LEFT_REAR_OFFSET);
        leftRear.setPID(DrivetrainConstants.STEER_P, DrivetrainConstants.STEER_I, DrivetrainConstants.STEER_D);
        rightRear.init(hardwareMap, "motorRR", "servoRR", "encoderRR", DrivetrainConstants.RIGHT_REAR_OFFSET);
        rightRear.setPID(DrivetrainConstants.STEER_P, DrivetrainConstants.STEER_I, DrivetrainConstants.STEER_D);

        otos = hardwareMap.get(SparkFunOTOS.class, "otos");
        configureOtos();
        isInitialized = true;
    }

    private void configureOtos() {
        setOtosBusSpeed(DrivetrainConstants.OTOS_FAST_I2C);
        otos.setLinearUnit(DistanceUnit.METER);
        otos.setAngularUnit(AngleUnit.RADIANS);

        // sensor offset (x forward, y left): reports the robot center
        SparkFunOTOS.Pose2D offset = new SparkFunOTOS.Pose2D(
                DrivetrainConstants.OTOS_FORWARD_IN * Pose2d.METERS_PER_INCH,
                DrivetrainConstants.OTOS_LEFT_IN * Pose2d.METERS_PER_INCH, 0);
        otos.setOffset(offset);

        otos.setLinearScalar(1.0);
        otos.setAngularScalar(1.0);

        otos.calibrateImu();
        otos.resetTracking();
    }

    /**
     * Speed of the I2C bus the OTOS is on (the whole bus: any other device on it must handle 400 kHz too).
     * The hub defaults to 100 kHz. Does nothing if the OTOS isn't on a hub I2C port.
     */
    private void setOtosBusSpeed(boolean fast) {
        I2cDeviceSynchSimple client = otos.getDeviceClient();
        if (client instanceof I2cDeviceSynchImplOnSimple) client = ((I2cDeviceSynchImplOnSimple) client).getSimple();
        if (client instanceof LynxI2cDeviceSynch) {
            ((LynxI2cDeviceSynch) client).setBusSpeed(fast ? LynxI2cDeviceSynch.BusSpeed.FAST_400K
                                                           : LynxI2cDeviceSynch.BusSpeed.STANDARD_100K);
            otosBusSpeed = fast ? "400 kHz" : "100 kHz";
        } else {
            otosBusSpeed = "not changed (" + client.getClass().getSimpleName() + ")";
        }
    }

    @Override
    public void periodic() {
        if (!isInitialized) return;

        // Time between loops (this runs once per loop in every OpMode), smoothed
        long now = System.nanoTime();
        if (lastLoopNs != 0) {
            double ms = (now - lastLoopNs) / 1e6;
            if (ms < 1000) loopMs = Double.isNaN(loopMs) ? ms : loopMs + LOOP_FILTER * (ms - loopMs);
        }
        lastLoopNs = now;

        update();

        // Dashboard every DASHBOARD_PERIOD_MS, not every loop (string formatting is slow on the hub)
        if (now - lastDashboardNs >= DrivetrainConstants.DASHBOARD_PERIOD_MS * 1e6) {
            updateDashboard();
            lastDashboardNs = now;
        }
    }

    /** Smoothed time between loops (ms). NaN before the second loop. */
    public double getLoopMs() {
        return loopMs;
    }

    /** OTOS I2C bus speed set at INIT, for telemetry. */
    public String getOtosBusSpeed() {
        return otosBusSpeed;
    }

    private void update() {
        // one I2C read: pos, vel, acc
        otos.getPosVelAcc(otosPos, otosVel, otosAcc);
        pose = new Pose2d(otosPos.x, otosPos.y, new Rotation2d(otosPos.h));
        fieldVelocity = new ChassisSpeeds(otosVel.x, otosVel.y, otosVel.h);

        leftFront.update(DrivetrainConstants.LF_STEER_P,
                DrivetrainConstants.LF_STEER_I, DrivetrainConstants.LF_STEER_D);
        rightFront.update(DrivetrainConstants.RF_STEER_P,
                DrivetrainConstants.RF_STEER_I, DrivetrainConstants.RF_STEER_D);
        leftRear.update(DrivetrainConstants.LR_STEER_P,
                DrivetrainConstants.LR_STEER_I, DrivetrainConstants.LR_STEER_D);
        rightRear.update(DrivetrainConstants.RR_STEER_P,
                DrivetrainConstants.RR_STEER_I, DrivetrainConstants.RR_STEER_D);
    }

    public void drive(ChassisSpeeds speeds) {
        SwerveModuleState[] states = kinematics.toSwerveModuleStates(speeds);
        SwerveDriveKinematics.desaturateWheelSpeeds(states, DrivetrainConstants.MAX_SPEED_MPS);

        leftFront.setDesiredState(states[0]);
        rightFront.setDesiredState(states[1]);
        leftRear.setDesiredState(states[2]);
        rightRear.setDesiredState(states[3]);

        lastDesiredStates = states;
    }

    /** X-lock: wheels toward the center, speed 0. Call every loop; drive() leaves it. */
    public void lock() {
        SwerveModuleState[] states = new SwerveModuleState[] {
                new SwerveModuleState(0.0, Rotation2d.fromDegrees(45)),    // left front
                new SwerveModuleState(0.0, Rotation2d.fromDegrees(-45)),   // right front
                new SwerveModuleState(0.0, Rotation2d.fromDegrees(-45)),   // left rear
                new SwerveModuleState(0.0, Rotation2d.fromDegrees(45))     // right rear
        };

        leftFront.setDesiredState(states[0]);
        rightFront.setDesiredState(states[1]);
        leftRear.setDesiredState(states[2]);
        rightRear.setDesiredState(states[3]);

        // idle sticks keep the last headings: stay in the X after release
        kinematics.resetHeadings(states[0].angle, states[1].angle, states[2].angle, states[3].angle);

        lastDesiredStates = states;
    }

    public void driveFieldCentric(ChassisSpeeds fieldSpeeds) {
        drive(ChassisSpeeds.fromFieldRelativeSpeeds(
                fieldSpeeds.vxMetersPerSecond,
                fieldSpeeds.vyMetersPerSecond,
                fieldSpeeds.omegaRadiansPerSecond,
                getPose().getHeading()
        ));
    }

    public Pose2d getPose() {
        return pose;
    }
    public void setPose(Pose2d pose){
        otos.setPosition(new SparkFunOTOS.Pose2D(pose.x, pose.y, pose.heading.getRadians()));
        poseKnown = true;
        update();   // not periodic(): this isn't a loop, so it mustn't count in the loop time
    }

    public void resetPose() {
        if (isInitialized) otos.resetTracking();
        poseKnown = false;
    }

    /** OTOS velocity (m/s, rad/s). */
    public ChassisSpeeds getFieldVelocity() {
        return fieldVelocity;
    }

    /** setPose called, no resetPose since. */
    public boolean isPoseKnown() {
        return poseKnown;
    }

    public void setDriverForward(Rotation2d fieldHeading) {
        driverForward = fieldHeading;
    }

    /** Forward = current facing (pose kept). */
    public void resetDriverForward() {
        driverForward = getPose().getHeading();
    }

    /** Field-centric from the driver's forward, not +X. */
    public void driveDriverCentric(ChassisSpeeds driverSpeeds) {
        drive(ChassisSpeeds.fromFieldRelativeSpeeds(
                driverSpeeds.vxMetersPerSecond,
                driverSpeeds.vyMetersPerSecond,
                driverSpeeds.omegaRadiansPerSecond,
                getPose().getHeading().minus(driverForward)
        ));
    }

    public void setPathOverlay(Path path, Translation2d target, double crossTrackMeters){
        overlayPath = path;
        overlayTarget = target;
        overlayCrossTrack = crossTrackMeters;
    }

    private void updateDashboard() {
        Pose2d pose = getPose();
        SwerveModuleState[] currentStates = new SwerveModuleState[] {
                leftFront.getState(),
                rightFront.getState(),
                leftRear.getState(),
                rightRear.getState()
        };

        TelemetryPacket packet = new TelemetryPacket();

        // AdvantageScope: [x, y, rot] (m, rad)
        packet.put("Odometry", String.format(java.util.Locale.US, "[%.3f, %.3f, %.3f]",
                pose.x, pose.y, pose.heading.getRadians()));

        // AdvantageScope: [angle1, vel1, angle2, vel2, ...]
        packet.put("RealStates", String.format(java.util.Locale.US, "[%.3f, %.3f, %.3f, %.3f, %.3f, %.3f, %.3f, %.3f]",
                currentStates[0].angle.getRadians(), currentStates[0].speedMetersPerSecond,
                currentStates[1].angle.getRadians(), currentStates[1].speedMetersPerSecond,
                currentStates[2].angle.getRadians(), currentStates[2].speedMetersPerSecond,
                currentStates[3].angle.getRadians(), currentStates[3].speedMetersPerSecond
        ));

        packet.put("DesiredStates", String.format(java.util.Locale.US, "[%.3f, %.3f, %.3f, %.3f, %.3f, %.3f, %.3f, %.3f]",
                lastDesiredStates[0].angle.getRadians(), lastDesiredStates[0].speedMetersPerSecond,
                lastDesiredStates[1].angle.getRadians(), lastDesiredStates[1].speedMetersPerSecond,
                lastDesiredStates[2].angle.getRadians(), lastDesiredStates[2].speedMetersPerSecond,
                lastDesiredStates[3].angle.getRadians(), lastDesiredStates[3].speedMetersPerSecond
        ));

        // Dashboard field
        Canvas fieldOverlay = packet.fieldOverlay();
        double xInches = pose.x * 39.3701;
        double yInches = pose.y * 39.3701;
        fieldOverlay.setStroke("#3F51B5");
        fieldOverlay.strokeCircle(xInches, yInches, 9);
        fieldOverlay.setStroke("#FF5722");
        double lineX = xInches + Math.cos(pose.heading.getRadians()) * 12;
        double lineY = yInches + Math.sin(pose.heading.getRadians()) * 12;
        fieldOverlay.strokeLine(xInches, yInches, lineX, lineY);

        packet.put("Speed (m/s)", Math.hypot(fieldVelocity.vxMetersPerSecond, fieldVelocity.vyMetersPerSecond));
        packet.put("Loop (ms)", loopMs);
        packet.put("OTOS I2C", otosBusSpeed);

        if (overlayPath != null) {
            int n = overlayPath.numSegments() + 1;
            double[] xs = new double[n];
            double[] ys = new double[n];
            for (int i = 0; i < n; i++) {
                xs[i] = overlayPath.xy(i).getX() / Pose2d.METERS_PER_INCH;
                ys[i] = overlayPath.xy(i).getY() / Pose2d.METERS_PER_INCH;
            }
            fieldOverlay.setStroke("#9E9E9E");
            fieldOverlay.strokePolyline(xs, ys);
            packet.put("Path cross-track (in)", overlayCrossTrack / Pose2d.METERS_PER_INCH);
        }
        if (overlayTarget != null) {
            fieldOverlay.setFill("#FF5722");
            fieldOverlay.fillCircle(overlayTarget.getX() / Pose2d.METERS_PER_INCH,
                    overlayTarget.getY() / Pose2d.METERS_PER_INCH, 2);
        }

        FtcDashboard.getInstance().sendTelemetryPacket(packet);
    }
}

package org.firstinspires.ftc.teamcode.commands;

import com.pedropathing.ivy.CommandBuilder;
import org.firstinspires.ftc.teamcode.constants.DrivetrainConstants;
import org.firstinspires.ftc.teamcode.swerve.SwerveDrivetrain;
import org.firstinspires.ftc.teamcode.util.ChassisSpeeds;
import org.firstinspires.ftc.teamcode.util.DrivetrainPIDController;
import org.firstinspires.ftc.teamcode.util.Pose2d;

/** Straight to one pose with the drivetrain PID. */
public class PIDToPosition extends CommandBuilder {
    private final SwerveDrivetrain drivetrain;
    private final DrivetrainPIDController controller;
    private final Pose2d targetPose;
    private boolean arrived;   // worked out in drive(), because Ivy asks for it before the first drive()

    public PIDToPosition(SwerveDrivetrain drivetrain, Pose2d targetPose, DrivetrainConstants.DrivetrainPIDConstants constants) {
        this.drivetrain = drivetrain;
        this.targetPose = targetPose;
        this.controller = new DrivetrainPIDController(constants);
        requiring(drivetrain);
        setStart(this::begin);
        setExecute(this::drive);
        setDone(() -> arrived);
        setEnd(reason -> drivetrain.drive(new ChassisSpeeds(0, 0, 0)));
    }

    public PIDToPosition(SwerveDrivetrain drivetrain, Pose2d targetPose) {
        this(drivetrain, targetPose, DrivetrainConstants.autoPIDConstants);
    }

    private void begin() {
        controller.reset();
        arrived = false;
    }

    private void drive() {
        Pose2d currentPose = drivetrain.getPose();
        ChassisSpeeds speeds = controller.calculate(currentPose, targetPose);
        drivetrain.driveFieldCentric(speeds);
        arrived = settled();
    }

    private boolean settled() {
        ChassisSpeeds v = drivetrain.getFieldVelocity();
        return controller.atPosition()
                && Math.hypot(v.vxMetersPerSecond, v.vyMetersPerSecond) < DrivetrainConstants.SETTLE_SPEED
                && Math.abs(v.omegaRadiansPerSecond) < DrivetrainConstants.SETTLE_TURN_RATE;
    }
}

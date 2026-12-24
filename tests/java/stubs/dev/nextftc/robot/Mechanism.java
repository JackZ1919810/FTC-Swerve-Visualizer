package dev.nextftc.robot;

import com.pedropathing.ivy.Command;
import com.pedropathing.ivy.CommandBuilder;
import com.pedropathing.ivy.commands.Commands;

public interface Mechanism {
    default void periodic() {}
    default Command getDefaultCommand() { return infinite(() -> {}); }
    default CommandBuilder instant(Runnable action) { return Commands.instant(action).requiring(this); }
    default CommandBuilder infinite(Runnable action) { return Commands.infinite(action).requiring(this); }
}

package dev.nextftc.ftc;

import com.qualcomm.robotcore.hardware.HardwareMap;
import dev.nextftc.core.commands.CommandManager;
import dev.nextftc.core.components.Component;
import harness.TestOpMode;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;

/** The order of NextFTCOpMode.runOpMode() in dev.nextftc:ftc:1.1.0, cut into the phases the test needs. */
public abstract class NextFTCOpMode implements TestOpMode {
    public HardwareMap hardwareMap = TestOpMode.HARDWARE;
    private final Set<Component> components = new LinkedHashSet<>(Collections.<Component>singleton(CommandManager.INSTANCE));

    public final void addComponents(Component... more) { components.addAll(Arrays.asList(more)); }

    public void onInit() {}
    public void onWaitForStart() {}
    public void onStartButtonPressed() {}
    public void onUpdate() {}
    public void onStop() {}

    @Override
    public void testInit() {
        components.forEach(Component::preInit);
        onInit();
        components.forEach(Component::postInit);
        components.forEach(Component::preWaitForStart);
        onWaitForStart();
        components.forEach(Component::postWaitForStart);
    }

    @Override
    public void testStart() {
        components.forEach(Component::preStartButtonPressed);
        onStartButtonPressed();
        components.forEach(Component::postStartButtonPressed);
    }

    @Override
    public boolean testLoop() {
        components.forEach(Component::preUpdate);
        onUpdate();
        components.forEach(Component::postUpdate);
        return CommandManager.INSTANCE.hasCommands();
    }

    @Override
    public void testStop() {
        components.forEach(Component::preStop);
        onStop();
        components.forEach(Component::postStop);
    }
}

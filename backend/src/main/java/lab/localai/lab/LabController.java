package lab.localai.lab;

import java.math.BigDecimal;
import java.net.URI;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/lab")
class LabController {
    private static final String OWNER = "(SELECT id FROM users WHERE username = :member)";
    private static final String EXPERIMENTS = """
        SELECT x.id, g.name AS gpu, g.vram_gib, e.cpu, e.ram_gib, e.connection,
            e.os, e.runtime, e.runtime_version, e.driver_version, m.name AS model,
            x.model_revision, x.quantization, x.outcome, x.measured_on, x.context_tokens,
            x.tokens_per_second, x.ttft_ms, x.peak_vram_mib, x.elapsed_ms, x.notes,
            'SELF_REPORTED' AS verification
        FROM lab_experiments x JOIN lab_environments e ON e.id = x.environment_id
        JOIN lab_gpus g ON g.id = e.gpu_id JOIN lab_models m ON m.id = x.model_id
        """;
    private final JdbcClient database;

    LabController(JdbcClient database) {
        this.database = database;
    }

    @GetMapping("/catalog")
    Catalog catalog() {
        return new Catalog(
            database.sql("SELECT * FROM lab_gpus ORDER BY name").query(Gpu.class).list(),
            database.sql("SELECT * FROM lab_models ORDER BY name").query(Model.class).list());
    }

    @GetMapping("/devices")
    List<Device> devices(Principal member) {
        return database.sql("""
            SELECT id, name, gpu_id, cpu, ram_gib, connection FROM lab_devices
            WHERE archived_at IS NULL AND owner_id =
            """ + OWNER + " ORDER BY name, id")
            .param("member", member.getName()).query(Device.class).list();
    }

    @PostMapping("/devices")
    ResponseEntity<Created> createDevice(@RequestBody DeviceInput input, Principal member) {
        return saveDevice(UUID.randomUUID(), input, member, true);
    }

    @PutMapping("/devices/{id}")
    ResponseEntity<Created> updateDevice(@PathVariable UUID id, @RequestBody DeviceInput input, Principal member) {
        return saveDevice(id, input, member, false);
    }

    private ResponseEntity<Created> saveDevice(UUID id, DeviceInput input, Principal member, boolean create) {
        String gpu = text(input.gpuId(), 80, true);
        if (!database.sql("SELECT EXISTS (SELECT 1 FROM lab_gpus WHERE id = :gpu)")
            .param("gpu", gpu).query(Boolean.class).single()) {
            throw invalid("Unknown GPU");
        }

        String sql = create ? """
            INSERT INTO lab_devices (id, name, gpu_id, cpu, ram_gib, connection, owner_id)
            VALUES (:id, :name, :gpu, :cpu, :ram, :connection,
            """ + OWNER + ")" : """
            UPDATE lab_devices SET name = :name, gpu_id = :gpu, cpu = :cpu, ram_gib = :ram,
                connection = :connection
            WHERE id = :id AND archived_at IS NULL AND owner_id =
            """ + OWNER;
        int changed = database.sql(sql)
            .param("id", id).param("member", member.getName())
            .param("name", text(input.name(), 80, true)).param("gpu", gpu)
            .param("cpu", text(input.cpu(), 100, false)).param("ram", range(input.ramGib(), 4096))
            .param("connection", text(input.connection(), 80, false)).update();
        requireFound(changed);
        return ResponseEntity.status(create ? HttpStatus.CREATED : HttpStatus.OK).body(new Created(id));
    }

    @DeleteMapping("/devices/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void archive(@PathVariable UUID id, Principal member) {
        requireFound(database.sql("""
            UPDATE lab_devices SET archived_at = CURRENT_TIMESTAMP
            WHERE id = :id AND archived_at IS NULL AND owner_id =
            """ + OWNER).param("id", id).param("member", member.getName()).update());
    }

    @GetMapping("/environments")
    List<Environment> environments(Principal member) {
        return database.sql("""
            SELECT e.id, e.device_id, d.name AS device_name, g.name AS gpu, e.os,
                e.runtime, e.runtime_version, e.driver_version
            FROM lab_environments e JOIN lab_devices d ON d.id = e.device_id
            JOIN lab_gpus g ON g.id = e.gpu_id
            WHERE d.archived_at IS NULL AND d.owner_id =
            """ + OWNER + " ORDER BY d.name, e.os, e.runtime, e.id")
            .param("member", member.getName()).query(Environment.class).list();
    }

    @PostMapping("/environments")
    ResponseEntity<Created> createEnvironment(@RequestBody EnvironmentInput input, Principal member) {
        UUID id = UUID.randomUUID();
        requireFound(database.sql("""
            INSERT INTO lab_environments (id, device_id, gpu_id, cpu, ram_gib, connection,
                os, runtime, runtime_version, driver_version)
            SELECT :id, d.id, d.gpu_id, d.cpu, d.ram_gib, d.connection,
                :os, :runtime, :version, :driver
            FROM lab_devices d WHERE d.id = :device AND d.archived_at IS NULL AND d.owner_id =
            """ + OWNER)
            .param("id", id).param("device", input.deviceId()).param("member", member.getName())
            .param("os", text(input.os(), 80, true)).param("runtime", text(input.runtime(), 80, true))
            .param("version", text(input.runtimeVersion(), 50, true))
            .param("driver", text(input.driverVersion(), 50, false)).update());
        return ResponseEntity.status(HttpStatus.CREATED).body(new Created(id));
    }

    @GetMapping("/experiments")
    List<Experiment> experiments(@RequestParam(required = false) UUID comparableTo) {
        if (comparableTo != null) {
            return database.sql(EXPERIMENTS + """
                JOIN lab_experiments baseline ON baseline.id = :baseline AND baseline.id <> x.id
                JOIN lab_environments baseline_env ON baseline_env.id = baseline.environment_id
                WHERE x.model_id = baseline.model_id AND x.model_revision = baseline.model_revision
                    AND x.quantization = baseline.quantization AND x.context_tokens = baseline.context_tokens
                    AND ROW(e.gpu_id, e.os, e.runtime, e.runtime_version,
                        e.cpu, e.ram_gib, e.connection, e.driver_version) IS NOT DISTINCT FROM
                    ROW(baseline_env.gpu_id, baseline_env.os, baseline_env.runtime, baseline_env.runtime_version,
                        baseline_env.cpu, baseline_env.ram_gib, baseline_env.connection, baseline_env.driver_version)
                ORDER BY x.measured_on DESC, x.id DESC LIMIT 20
                """).param("baseline", comparableTo).query(Experiment.class).list();
        }
        return database.sql(EXPERIMENTS + " ORDER BY x.created_at DESC, x.id DESC")
            .query(Experiment.class).list();
    }

    @GetMapping("/experiments/{id}")
    Experiment experiment(@PathVariable UUID id) {
        return database.sql(EXPERIMENTS + " WHERE x.id = :id").param("id", id)
            .query(Experiment.class).optional().orElseThrow(LabController::notFound);
    }

    @PostMapping("/experiments")
    ResponseEntity<Created> createExperiment(@RequestBody ExperimentInput input, Principal member) {
        if (input.outcome() == null || !Set.of("SUCCESS", "FAILURE").contains(input.outcome())
            || input.measuredOn() == null || input.measuredOn().getYear() < 2000
            || input.measuredOn().isAfter(LocalDate.now().plusDays(1)) || !Boolean.TRUE.equals(input.publish())) {
            throw invalid("Invalid outcome, date or publication consent");
        }
        BigDecimal speed = input.tokensPerSecond();
        if (speed != null && (!"SUCCESS".equals(input.outcome()) || speed.scale() > 3
            || speed.signum() <= 0 || speed.compareTo(BigDecimal.valueOf(1_000_000)) > 0)) {
            throw invalid("Invalid token generation speed");
        }

        String model = text(input.modelId(), 80, true);
        if (!database.sql("SELECT EXISTS (SELECT 1 FROM lab_models WHERE id = :model)")
            .param("model", model).query(Boolean.class).single()) {
            throw invalid("Unknown model");
        }
        UUID id = UUID.randomUUID();
        requireFound(database.sql("""
            INSERT INTO lab_experiments (id, environment_id, model_id, model_revision, quantization,
                outcome, measured_on, context_tokens, tokens_per_second, ttft_ms, peak_vram_mib, elapsed_ms, notes)
            SELECT :id, e.id, :model, :revision, :quant, :outcome, :measured, :context,
                :speed, :ttft, :vram, :elapsed, :notes
            FROM lab_environments e JOIN lab_devices d ON d.id = e.device_id
            WHERE e.id = :environment AND d.archived_at IS NULL AND d.owner_id =
            """ + OWNER)
            .param("id", id).param("environment", input.environmentId()).param("member", member.getName())
            .param("model", model).param("revision", text(input.modelRevision(), 100, true))
            .param("quant", text(input.quantization(), 50, true)).param("outcome", input.outcome())
            .param("measured", input.measuredOn()).param("context", range(input.contextTokens(), 10_000_000))
            .param("speed", speed).param("ttft", range(input.ttftMs(), 86_400_000))
            .param("vram", range(input.peakVramMib(), 4_194_304))
            .param("elapsed", range(input.elapsedMs(), 86_400_000))
            .param("notes", text(input.notes(), 1500, false)).update());
        return ResponseEntity.created(URI.create("/api/lab/experiments/" + id)).body(new Created(id));
    }

    private static String text(String value, int max, boolean required) {
        String trimmed = value == null ? "" : value.strip();
        if (trimmed.length() > max || trimmed.indexOf(0) >= 0 || required && trimmed.isBlank()) {
            throw invalid("Invalid text field");
        }
        return trimmed.isBlank() ? null : trimmed;
    }

    private static Integer range(Integer value, int max) {
        if (value != null && (value < 1 || value > max)) throw invalid("Number out of range");
        return value;
    }

    private static void requireFound(int changed) {
        if (changed == 0) throw notFound();
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    record Created(UUID id) {}
    record Gpu(String id, String name, int vramGib, String sourceUrl) {}
    record Model(String id, String name, String provider, String parameters, String license, String sourceUrl) {}
    record Catalog(List<Gpu> gpus, List<Model> models) {}
    record Device(UUID id, String name, String gpuId, String cpu, Integer ramGib, String connection) {}
    record DeviceInput(String name, String gpuId, String cpu, Integer ramGib, String connection) {}
    record Environment(UUID id, UUID deviceId, String deviceName, String gpu, String os,
                       String runtime, String runtimeVersion, String driverVersion) {}
    record EnvironmentInput(UUID deviceId, String os, String runtime, String runtimeVersion, String driverVersion) {}
    record ExperimentInput(UUID environmentId, String modelId, String modelRevision, String quantization,
                           String outcome, LocalDate measuredOn, Integer contextTokens, BigDecimal tokensPerSecond,
                           Integer ttftMs, Integer peakVramMib, Integer elapsedMs, String notes, Boolean publish) {}
    record Experiment(UUID id, String gpu, int vramGib, String cpu, Integer ramGib, String connection, String os,
                      String runtime, String runtimeVersion, String driverVersion, String model, String modelRevision,
                      String quantization, String outcome, LocalDate measuredOn, Integer contextTokens,
                      BigDecimal tokensPerSecond, Integer ttftMs, Integer peakVramMib, Integer elapsedMs,
                      String notes, String verification) {}
}

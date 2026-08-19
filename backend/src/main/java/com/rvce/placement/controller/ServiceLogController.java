package com.rvce.placement.controller;

import com.rvce.placement.model.VehicleServiceLog;
import com.rvce.placement.repository.ServiceLogRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/services")
public class ServiceLogController {

    @Autowired
    private ServiceLogRepository repository;

    @Autowired
    private KafkaTemplate<String, Object> kafkaTemplate;

    private static final String TOPIC = "service-logs";

    @PostMapping
    public VehicleServiceLog createServiceLog(@RequestHeader("X-TenantID") String tenantId, 
                                              @RequestBody VehicleServiceLog log) {
        log.setTenantId(tenantId);
        log.setStatus("PENDING");
        VehicleServiceLog savedLog = repository.save(log);
        
        // Broadcast event asynchronously to Kafka for the AI module to consume
        kafkaTemplate.send(TOPIC, savedLog.getVin(), savedLog);
        return savedLog;
    }

    @GetMapping("/{vin}")
    @Cacheable(value = "vehicles", key = "#vin") // Drastically reduces database latency
    public List<VehicleServiceLog> getHistoryByVin(@PathVariable String vin) {
        System.out.println("Executing SQL database fetch for VIN: " + vin);
        return repository.findByVin(vin);
    }
}

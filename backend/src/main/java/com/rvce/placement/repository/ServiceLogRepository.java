package com.rvce.placement.repository;

import com.rvce.placement.model.VehicleServiceLog;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ServiceLogRepository extends JpaRepository<VehicleServiceLog, Long> {
    List<VehicleServiceLog> findByVin(String vin);
}

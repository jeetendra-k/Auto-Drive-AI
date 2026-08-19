package com.rvce.placement.model;

import jakarta.persistence.*;
import lombok.*;
import java.io.Serializable;

@Entity
@Table(name = "service_logs")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VehicleServiceLog implements Serializable {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    
    private String tenantId; // Simulates Tekion's Multi-Tenant Isolation
    private String vin;      // Vehicle Identification Number
    private String customerName;
    private String issueDescription;
    private String status;   // PENDING, IN_PROGRESS, COMPLETED
}

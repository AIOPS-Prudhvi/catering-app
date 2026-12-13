package com.catering.order;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;

@Entity
@Table(name = "orders")
@Getter
@Setter
public class Order {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String userId;
    private String customerName;
    private String eventType;     // Wedding, Birthday Party, ...
    private String eventDate;
    private int guests;
    private String address;

    @Column(length = 4000)
    private String itemsJson;     // selected dishes stored as JSON text

    private double totalAmount;
    private String status = "PENDING";   // PENDING -> PAID
    private LocalDateTime createdAt = LocalDateTime.now();
}

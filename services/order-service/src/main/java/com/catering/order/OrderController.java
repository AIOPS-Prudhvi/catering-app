package com.catering.order;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class OrderController {

    private final OrderRepository repo;
    private final RabbitTemplate rabbit;
    private final ObjectMapper mapper = new ObjectMapper();

    public OrderController(OrderRepository repo, RabbitTemplate rabbit) {
        this.repo = repo;
        this.rabbit = rabbit;
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("service", "order-service", "status", "UP");
    }

    @SuppressWarnings("unchecked")
    @PostMapping("/orders")
    public ResponseEntity<?> create(@RequestBody Map<String, Object> body) throws Exception {
        List<Map<String, Object>> items = (List<Map<String, Object>>) body.get("items");
        int guests = body.get("guests") == null ? 0 : ((Number) body.get("guests")).intValue();
        if (items == null || items.isEmpty() || guests <= 0 || body.get("userId") == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "userId, items and guests are required"));
        }

        // total = (sum of price per plate of the chosen dishes) x number of guests
        double perPlate = items.stream()
                .mapToDouble(i -> ((Number) i.get("pricePerPlate")).doubleValue()).sum();

        Order o = new Order();
        o.setUserId(String.valueOf(body.get("userId")));
        o.setCustomerName(String.valueOf(body.get("customerName")));
        o.setEventType(String.valueOf(body.get("eventType")));
        o.setEventDate(String.valueOf(body.get("eventDate")));
        o.setAddress(String.valueOf(body.get("address")));
        o.setGuests(guests);
        o.setItemsJson(mapper.writeValueAsString(items));
        o.setTotalAmount(perPlate * guests);
        repo.save(o);

        // Publish an event; the Notification Service picks it up from RabbitMQ
        String event = mapper.writeValueAsString(Map.of(
                "orderId", o.getId(),
                "userId", o.getUserId(),
                "message", "Order #" + o.getId() + " placed for " + o.getEventType()
                        + " (" + guests + " guests). Total ₹" + o.getTotalAmount()));
        rabbit.convertAndSend("catering.events", "order.created", event);

        return ResponseEntity.status(201).body(o);
    }

    @GetMapping("/orders")
    public List<Order> list(@RequestParam String userId) {
        return repo.findByUserIdOrderByIdDesc(userId);
    }

    @GetMapping("/orders/{id}")
    public ResponseEntity<Order> get(@PathVariable Long id) {
        return repo.findById(id).map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());
    }

    // Called by the Payment Service after a successful payment
    @PutMapping("/orders/{id}/status")
    public ResponseEntity<Order> updateStatus(@PathVariable Long id, @RequestBody Map<String, String> body) {
        return repo.findById(id).map(o -> {
            o.setStatus(body.get("status"));
            return ResponseEntity.ok(repo.save(o));
        }).orElse(ResponseEntity.notFound().build());
    }
}

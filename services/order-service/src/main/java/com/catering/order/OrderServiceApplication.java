package com.catering.order;

import org.springframework.amqp.core.TopicExchange;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class OrderServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(OrderServiceApplication.class, args);
    }

    // The RabbitMQ exchange all services share (declared automatically on first connection)
    @Bean
    public TopicExchange cateringExchange() {
        return new TopicExchange("catering.events", true, false);
    }
}

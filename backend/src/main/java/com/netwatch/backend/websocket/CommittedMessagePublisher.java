package com.netwatch.backend.websocket;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.*;

@Component
public class CommittedMessagePublisher {
    private final SimpMessagingTemplate template;
    public CommittedMessagePublisher(SimpMessagingTemplate template) { this.template = template; }

    public void send(String destination, Object message) {
        // DTO를 미리 만들고 성공한 트랜잭션의 메시지만 클라이언트로 보낸다.
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { template.convertAndSend(destination, message); }
            });
        } else {
            template.convertAndSend(destination, message);
        }
    }
}

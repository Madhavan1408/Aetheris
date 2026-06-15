import { useEffect, useRef, useCallback } from 'react';
import { usePatientStore } from '../store/patientStore';
import { useAlertStore } from '../store/alertStore';
import { useAuthStore } from '../store/authStore';

export const useMonitorWebSocket = () => {
  const token = useAuthStore((state) => state.token);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setWsConnected = usePatientStore((state) => state.setWsConnected);
  const updatePatientVitals = usePatientStore((state) => state.updatePatientVitals);
  const removePatient = usePatientStore((state) => state.removePatient);
  const updateAssignment = usePatientStore((state) => state.updateAssignment);
  const addAlert = useAlertStore((state) => state.addAlert);

  const socketRef = useRef(null);
  const reconnectDelayRef = useRef(1000);
  const reconnectTimeoutRef = useRef(null);

  const connect = useCallback(() => {
    if (!isAuthenticated || !token) return;

    // Clean prior sockets
    if (socketRef.current) {
      socketRef.current.close();
    }

    const wsScheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    // Match backend port 8000
    const wsURL = `${wsScheme}//localhost:8000/ws/monitor?token=${token}`;
    
    console.log("[WebSocket] Connecting to", wsURL);
    const ws = new WebSocket(wsURL);
    socketRef.current = ws;

    ws.onopen = () => {
      console.log("[WebSocket] Connected successfully.");
      setWsConnected(true);
      reconnectDelayRef.current = 1000; // Reset delay
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        // console.log("[WebSocket] Received message", message.type);

        switch (message.type) {
          case 'full_state':
            // Overwrite all patient states
            const patientMap = {};
            message.patients.forEach(p => {
              patientMap[p.id] = p;
            });
            usePatientStore.setState({ patients: patientMap, lastUpdated: Date.now() });
            break;
            
          case 'patient_update':
            // message.id is numerical DB primary key, message.patient_id is PAT-XXXX code
            updatePatientVitals(message.id, message);
            break;
            
          case 'patient_discharged':
            // message.patient_id is numerical id
            removePatient(message.patient_id);
            break;
            
          case 'assignment_changed':
            updateAssignment(message.patient_id, message.nurse_id);
            break;
            
          case 'new_alert':
            addAlert(message.alert);
            break;

          case 'error':
            console.error("[WebSocket Server Error]", message.message);
            break;
            
          default:
            break;
        }
      } catch (err) {
        console.error("[WebSocket message parse error]", err);
      }
    };

    ws.onclose = (e) => {
      console.warn(`[WebSocket] Closed (Code: ${e.code}). Reconnecting...`);
      setWsConnected(false);
      
      // Exponential backoff reconnect
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      
      reconnectTimeoutRef.current = setTimeout(() => {
        reconnectDelayRef.current = Math.min(reconnectDelayRef.current * 1.5, 30000);
        connect();
      }, reconnectDelayRef.current);
    };

    ws.onerror = (err) => {
      console.error("[WebSocket Error]", err);
      ws.close();
    };

  }, [isAuthenticated, token, setWsConnected, updatePatientVitals, removePatient, updateAssignment, addAlert]);

  useEffect(() => {
    connect();
    
    return () => {
      if (socketRef.current) {
        // Remove event handlers to avoid reconnect loop on manual unmount
        socketRef.current.onclose = null;
        socketRef.current.close();
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      setWsConnected(false);
    };
  }, [connect, setWsConnected]);

  return {
    socket: socketRef.current,
    reconnect: connect
  };
};

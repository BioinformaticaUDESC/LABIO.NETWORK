DO $$
DECLARE
    t UUID := '00000000-0000-0000-0000-000000000001';
    a UUID := gen_random_uuid();
    b UUID := gen_random_uuid();
    h TEXT := repeat('a',64);
BEGIN
    IF acquire_server_lease(
        a,t,'server-1',1,'{}'
    ) IS DISTINCT FROM a THEN
        RAISE EXCEPTION 'Acquisition failed';
    END IF;

    IF acquire_server_lease(
        b,t,'server-2',1,'{}'
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Duplicate lease';
    END IF;

    IF renew_server_lease(a,'server-2',1) THEN
        RAISE EXCEPTION 'Wrong server accepted';
    END IF;

    IF renew_server_lease(a,'server-1',2) THEN
        RAISE EXCEPTION 'Wrong revision accepted';
    END IF;

    IF renew_server_lease(a,'server-1',1)
       IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Renewal failed';
    END IF;

    IF transition_server_lease(
        a,'server-1',1,'COMPLETED',h
    ) THEN
        RAISE EXCEPTION 'Invalid transition accepted';
    END IF;

    IF transition_server_lease(
        a,'server-1',1,'RUNNING'
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Running failed';
    END IF;

    IF transition_server_lease(
        a,'server-1',1,'UPLOADING'
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Uploading failed';
    END IF;

    IF transition_server_lease(
        a,'server-1',1,'COMPLETED',h
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Completion failed';
    END IF;

    IF transition_server_lease(
        a,'server-1',1,'COMPLETED',h
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Replay failed';
    END IF;

    IF transition_server_lease(
        a,'server-1',1,'COMPLETED',repeat('b',64)
    ) THEN
        RAISE EXCEPTION 'Conflicting digest accepted';
    END IF;

    IF (
        SELECT count(*)
        FROM server_execution_events
        WHERE lease_id=a
        AND new_state='COMPLETED'
    ) <> 1 THEN
        RAISE EXCEPTION 'Duplicate completion event';
    END IF;

    IF acquire_server_lease(
        b,t,'server-2',1,'{}'
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Completed task reassigned';
    END IF;

    RAISE NOTICE 'FUNCTIONAL_TESTS=PASS';
END;
$$;

DO $$
DECLARE
    t UUID := '00000000-0000-0000-0000-000000000002';
    a UUID := gen_random_uuid();
    b UUID := gen_random_uuid();
BEGIN
    IF acquire_server_lease(
        a,t,'server-1',1,'{}'
    ) IS DISTINCT FROM a THEN
        RAISE EXCEPTION 'Acquisition failed';
    END IF;

    UPDATE server_execution_leases
    SET created_at=clock_timestamp()-INTERVAL '10 minutes',
        expires_at=clock_timestamp()-INTERVAL '1 second'
    WHERE lease_id=a;

    IF renew_server_lease(a,'server-1',1) THEN
        RAISE EXCEPTION 'Expired lease renewed';
    END IF;

    IF expire_server_leases() <> 1 THEN
        RAISE EXCEPTION 'Expiration failed';
    END IF;

    IF acquire_server_lease(
        b,t,'server-2',1,'{}'
    ) IS DISTINCT FROM b THEN
        RAISE EXCEPTION 'Reassignment failed';
    END IF;

    IF (
        SELECT attempt
        FROM server_execution_leases
        WHERE lease_id=b
    ) <> 2 THEN
        RAISE EXCEPTION 'Attempt counter failed';
    END IF;

    IF transition_server_lease(
        a,'server-1',1,'RUNNING'
    ) THEN
        RAISE EXCEPTION 'Expired lease reactivated';
    END IF;

    RAISE NOTICE 'EXPIRATION_AND_FENCING=PASS';
END;
$$;

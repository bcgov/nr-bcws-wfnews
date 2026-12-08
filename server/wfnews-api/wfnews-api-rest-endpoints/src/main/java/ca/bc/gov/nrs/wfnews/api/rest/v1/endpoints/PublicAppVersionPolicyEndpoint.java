package ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import org.springframework.web.bind.annotation.CrossOrigin;

@Path("/publicAppVersionPolicy")
@CrossOrigin(origins = "*", allowedHeaders = "*")
public interface PublicAppVersionPolicyEndpoint {
	@GET
	@Produces({ MediaType.APPLICATION_JSON })
	Response getAppVersionPolicy();
}
